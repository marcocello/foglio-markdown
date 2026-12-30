export function decodeFragment(fragment: string) {
  try { return decodeURIComponent(fragment); } catch { return fragment; }
}

export function* headingTargets(root: HTMLElement) {
  const counts = new Map<string,number>();
  for (const heading of Array.from(root.querySelectorAll<HTMLElement>('h1,h2,h3,h4,h5,h6'))) {
    const slug = (heading.textContent ?? '').trim().toLowerCase().replace(/[^\p{L}\p{N}\p{M}\s_-]/gu,'').replace(/\s/g,'-');
    const count = counts.get(slug) ?? 0;
    counts.set(slug,count+1);
    yield {heading, slug:count ? slug+'-'+count : slug};
  }
}
