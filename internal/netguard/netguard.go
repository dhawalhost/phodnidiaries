// Package netguard makes HTTP clients for URLs that users supply (recipe links,
// custom AI endpoints). It refuses to connect to loopback, private, link-local and
// other internal addresses, so a user can't make the server reach its own network
// (other services on the machine, the router, cloud metadata endpoints).
package netguard

import (
	"context"
	"errors"
	"fmt"
	"net"
	"net/http"
	"net/netip"
	"net/url"
	"syscall"
	"time"
)

// ErrBlocked is returned when a user-supplied URL points at a non-public address.
var ErrBlocked = errors.New("this address is not allowed: only public internet addresses can be fetched")

var blockedPrefixes = mustPrefixes(
	"0.0.0.0/8",       // "this" network
	"100.64.0.0/10",   // carrier-grade NAT
	"192.0.0.0/24",    // IETF protocol assignments
	"192.0.2.0/24",    // documentation
	"198.18.0.0/15",   // benchmarking
	"198.51.100.0/24", // documentation
	"203.0.113.0/24",  // documentation
	"240.0.0.0/4",     // reserved, includes broadcast
	"64:ff9b::/96",    // NAT64: can map to private IPv4
	"64:ff9b:1::/48",  // local-use NAT64
	"2001:db8::/32",   // documentation
)

func mustPrefixes(cidrs ...string) []netip.Prefix {
	out := make([]netip.Prefix, len(cidrs))
	for i, c := range cidrs {
		out[i] = netip.MustParsePrefix(c)
	}
	return out
}

// IsPublic reports whether ip is a normal, publicly routable address.
func IsPublic(ip netip.Addr) bool {
	ip = ip.Unmap()
	if !ip.IsValid() || ip.IsLoopback() || ip.IsPrivate() || ip.IsUnspecified() ||
		ip.IsLinkLocalUnicast() || ip.IsLinkLocalMulticast() || ip.IsInterfaceLocalMulticast() ||
		ip.IsMulticast() {
		return false
	}
	for _, p := range blockedPrefixes {
		if p.Contains(ip) {
			return false
		}
	}
	return true
}

// CheckURL does the cheap checks before any connection: scheme and credentials.
// The address itself is checked at connect time, after DNS, so DNS tricks don't help.
func CheckURL(raw string) error {
	u, err := url.Parse(raw)
	if err != nil {
		return fmt.Errorf("invalid URL: %w", err)
	}
	if u.Scheme != "http" && u.Scheme != "https" {
		return fmt.Errorf("only http and https links are supported")
	}
	if u.User != nil {
		return fmt.Errorf("links with usernames or passwords are not supported")
	}
	if u.Hostname() == "" {
		return fmt.Errorf("invalid URL: missing host")
	}
	return nil
}

// NewClient returns an HTTP client for user-supplied URLs. With allowPrivate false,
// every connection (including after redirects) must go to a public address.
// allowPrivate is for local development only (for example a local Ollama server).
func NewClient(timeout time.Duration, allowPrivate bool) *http.Client {
	dialer := &net.Dialer{
		Timeout:   10 * time.Second,
		KeepAlive: 30 * time.Second,
		Control: func(_, address string, _ syscall.RawConn) error {
			if allowPrivate {
				return nil
			}
			host, _, err := net.SplitHostPort(address)
			if err != nil {
				return ErrBlocked
			}
			ip, err := netip.ParseAddr(host)
			if err != nil || !IsPublic(ip) {
				return ErrBlocked
			}
			return nil
		},
	}
	transport := &http.Transport{
		// Connect directly: going through a proxy would check the proxy's address, not the target's.
		Proxy: nil,
		DialContext: func(ctx context.Context, network, addr string) (net.Conn, error) {
			return dialer.DialContext(ctx, network, addr)
		},
		TLSHandshakeTimeout:   10 * time.Second,
		ResponseHeaderTimeout: timeout,
		MaxIdleConns:          10,
		IdleConnTimeout:       60 * time.Second,
	}
	return &http.Client{
		Timeout:   timeout,
		Transport: transport,
		CheckRedirect: func(req *http.Request, via []*http.Request) error {
			if len(via) >= 3 {
				return errors.New("too many redirects")
			}
			return CheckURL(req.URL.String())
		},
	}
}
