import { EXPERIENCE } from '@/components/story/storyData';
import { INK, INK_SOFT } from '@/theme';

/*
 * ExperienceSection — a plain list: years down the left, and beside each one
 * the roles that start that year, one line apiece on what the work is.
 */
export default function ExperienceSection() {
  return (
    <section
      aria-label="experience"
      style={{
        position: 'absolute',
        inset: 0,
        overflowY: 'auto',
        // The top clears the docked nav.
        padding: 'clamp(5.5rem, 17vh, 11rem) clamp(2rem, 9vw, 9rem) 2.5rem',
        fontFamily: 'var(--font-alte-haas-grotesk), Arial, sans-serif',
        color: INK,
      }}
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 'clamp(2.5rem, 7vh, 4.5rem)' }}>
        {EXPERIENCE.map(({ year, roles }) => (
          <div
            key={year}
            style={{
              display: 'grid',
              gridTemplateColumns: 'clamp(6rem, 13vw, 13rem) minmax(0, 1fr)',
              alignItems: 'baseline',
            }}
          >
            <h2 style={{ margin: 0, fontSize: 'clamp(1.35rem, 2.1vw, 1.9rem)', lineHeight: 1, fontWeight: 700 }}>
              {year}
            </h2>
            <ul
              style={{
                listStyle: 'none',
                margin: 0,
                padding: 0,
                display: 'flex',
                flexDirection: 'column',
                gap: 'clamp(1.4rem, 3.6vh, 2.25rem)',
              }}
            >
              {roles.map((role) => (
                <li key={role.key}>
                  <h3 style={{ margin: 0, fontSize: 'clamp(1.1rem, 1.5vw, 1.4rem)', lineHeight: 1.2, fontWeight: 700 }}>
                    <a
                      href={role.href}
                      target="_blank"
                      rel="noopener noreferrer"
                      style={{
                        color: 'inherit',
                        textDecoration: 'underline',
                        textDecorationThickness: '1.5px',
                        textUnderlineOffset: '0.18em',
                      }}
                    >
                      {role.company}
                    </a>
                    <span style={{ fontWeight: 400, color: INK_SOFT }}>, {role.title}</span>
                  </h3>
                  {role.description ? (
                    <p
                      style={{
                        margin: '0.35rem 0 0',
                        fontSize: 'clamp(0.95rem, 1.2vw, 1.15rem)',
                        lineHeight: 1.45,
                        textWrap: 'pretty',
                      }}
                    >
                      {role.description}
                    </p>
                  ) : null}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </section>
  );
}
