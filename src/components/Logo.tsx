/** A kadhai with three spice seeds jumping out: the moment of phodni. */
export function Logo({ size = 30 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
      <circle cx="16" cy="16" r="16" fill="var(--color-chilli)" />
      <path d="M6 16.5h20a10 10 0 0 1-20 0Z" fill="var(--color-cream)" />
      <path d="M4.5 16.5h3M24.5 16.5h3" stroke="var(--color-cream)" strokeWidth="2" strokeLinecap="round" />
      <circle cx="12" cy="10.5" r="1.6" fill="var(--color-turmeric)" />
      <circle cx="16.5" cy="7.5" r="1.6" fill="var(--color-turmeric)" />
      <circle cx="20.5" cy="11" r="1.6" fill="var(--color-turmeric)" />
    </svg>
  );
}
