type Stat = { value: string; label: string };

/**
 * The key numbers. On desktop: a row of bordered boxes. On phones: one line
 * that scrolls slowly on its own (CSS only). The list is repeated once so the
 * loop is seamless; the copy is hidden from assistive tech and from desktop.
 */
export function StatsMarquee({ items }: { items: Stat[] }) {
  return (
    <div className="kh-mq" style={{ ["--mq-count" as string]: items.length }}>
      <ul className="kh-mq-track">
        {items.map((item, i) => (
          <li key={i} className="kh-stat-box">
            <span className="kh-stat-value">{item.value}</span>
            <span className="kh-stat-label">{item.label}</span>
          </li>
        ))}
        {items.map((item, i) => (
          <li key={`dup-${i}`} className="kh-stat-box kh-mq-dup" aria-hidden="true">
            <span className="kh-stat-value">{item.value}</span>
            <span className="kh-stat-label">{item.label}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
