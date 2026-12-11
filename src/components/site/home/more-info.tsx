const LINKS = [
  { href: "/info/how", title: "How it works", text: "The steps from sign up to the final." },
  { href: "/info/judging", title: "Judging", text: "How teams are scored." },
  { href: "/info/faq", title: "FAQ", text: "Quick answers to common questions." },
  { href: "/info/about", title: "About the event", text: "Who runs it and what to expect." },
];

/** One compact strip of link cards to the longer information pages. */
export function MoreInfo() {
  return (
    <section className="kh-section kh-pale kh-more" aria-labelledby="kh-more-h">
      <div className="kh-wrap">
        <h2 id="kh-more-h" className="kh-more-title">More information</h2>
        <ul className="kh-more-list">
          {LINKS.map((l) => (
            <li key={l.href}>
              <a className="kh-more-card" href={l.href}>
                <span className="kh-more-name">{l.title}</span>
                <span className="kh-more-text">{l.text}</span>
                <span className="kh-more-go" aria-hidden="true">Read more</span>
              </a>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
