import React from 'react';
import { Link } from 'react-router-dom';
import { PageLayout } from './PageLayout';
import styles from './PageContent.module.css';

export const About: React.FC = () => {
  return (
    <PageLayout>
      <article className={styles.article}>
        <header className={styles.pageHeader}>
          <div className={styles.eyebrow}>
            <span className={styles.eyebrowDot} aria-hidden="true" />
            <span>About PEG · Concept &amp; Philosophy</span>
          </div>
          <h1 className={styles.title}>The Mumbai Night Guide</h1>
          <p className={styles.subtitle}>
            An independent, open-source tool built to help you navigate Mumbai nightlife with honest
            data and realistic planning.
          </p>
        </header>

        <section className={styles.section}>
          <p className={styles.lead}>
            PEG is a Mumbai-first nightlife discovery and planning utility. It is designed to answer
            the practical questions that matter on a night out: where to go next, what things actually
            cost once taxes and service charges hit the bill, which places are genuinely open right now,
            and how to hop between spots without wasting an hour in Western Express Highway traffic.
          </p>

          <div className={styles.callout}>
            <div className={styles.calloutTitle}>What PEG Is Not</div>
            <div className={styles.calloutText}>
              PEG is strictly an informational discovery and planning resource. It is{' '}
              <strong>not</strong> an alcohol delivery service, retail vendor, table reservation broker,
              or bar operator. We do not sell drinks, take commissions, process payments, or promote
              excessive consumption.
            </div>
          </div>
        </section>

        <section className={styles.section}>
          <h2 className={styles.sectionTitle}>Why PEG Exists</h2>
          <div className={styles.prose}>
            <p>
              Nightlife discovery in Mumbai is broken by commercial incentives. Mainstream aggregator apps
              prioritize venues that spend the most advertising money, hide effective drink prices behind
              undisclosed liquor taxes, and present opening hours that fail when a venue closes past
              midnight.
            </p>
            <p>
              PEG was conceived and built by <strong>Soham (WantedChip)</strong> to solve these
              frustrations. As someone who lives and spends evenings in Mumbai—from permit rooms in Dadar
              and craft taprooms in Bandra to late-night eateries in Colaba—Soham wanted a tool that
              respected the user with clean, transparent information and zero corporate fluff.
            </p>
          </div>
        </section>

        <section className={styles.section}>
          <h2 className={styles.sectionTitle}>The Core Tools</h2>
          <div className={styles.prose}>
            <p>
              PEG provides four tightly integrated tools built on pure domain algorithms and verified
              datasets:
            </p>
          </div>

          <div className={styles.grid}>
            <div className={styles.card}>
              <div className={styles.cardEyebrow}>01 · Discovery</div>
              <h3 className={styles.cardTitle}>Neighborhood Explorer</h3>
              <p className={styles.cardText}>
                Explore curated spots across 16 Mumbai Metropolitan Region (MMR) zones. Real-time open-now
                engine handling Indian Standard Time (IST) 4:00 AM day-rollovers, happy hour schedules,
                and neighbourhood vibes.
              </p>
            </div>

            <div className={styles.card}>
              <div className={styles.cardEyebrow}>02 · Route Optimization</div>
              <h3 className={styles.cardTitle}>Hop Planner</h3>
              <p className={styles.cardText}>
                Plan multi-stop pub crawls that make sense geographically. Calculates realistic auto, cab,
                and walking travel times between venues, keeping you in the zone and out of gridlock.
              </p>
            </div>

            <div className={styles.card}>
              <div className={styles.cardEyebrow}>03 · Algorithmic Spend</div>
              <h3 className={styles.cardTitle}>Budget Optimizer</h3>
              <p className={styles.cardText}>
                A bounded knapsack engine that calculates the optimal mix of drinks and bites for your
                budget ceiling, with full Maharashtra VAT (10% liquor, 5% food) and service charge math.
              </p>
            </div>

            <div className={styles.card}>
              <div className={styles.cardEyebrow}>04 · Fair Math</div>
              <h3 className={styles.cardTitle}>Bill Splitter</h3>
              <p className={styles.cardText}>
                Split the check fairly without friction. Accurately isolates non-drinker items, handles
                unequal rounds, and resolves rounding down to whole rupees using the largest remainder
                method.
              </p>
            </div>
          </div>
        </section>

        <section className={styles.section}>
          <h2 className={styles.sectionTitle}>Our Commitment to Data Honesty</h2>
          <div className={styles.prose}>
            <p>
              We operate under a simple, non-negotiable rule:{' '}
              <em>Never fabricate data.</em>
            </p>
            <ul>
              <li>
                <strong>No sponsored placements:</strong> Venues cannot pay to rank higher, get featured
                badges, or alter search results.
              </li>
              <li>
                <strong>Missing data is honest data:</strong> If a price, happy hour rule, or contact is
                unverified, we show it as missing or unverified rather than guessing a number.
              </li>
              <li>
                <strong>Provenance on every fact:</strong> Every price point and timing fact in our database
                is linked to a source type (physical menu photo, official receipt, or field visit) and an
                explicit verification timestamp.
              </li>
            </ul>
          </div>
        </section>

        <section className={styles.section}>
          <h2 className={styles.sectionTitle}>Open Source &amp; Community Driven</h2>
          <div className={styles.prose}>
            <p>
              PEG is 100% open source under the <strong>MIT License</strong>. All frontend logic,
              optimization algorithms, and data verification scripts are public. We believe that urban
              utilities should belong to the communities that use them.
            </p>
            <p>
              Found a menu with updated prices or a new dive bar that deserves a shout? PEG relies on
              community corrections to keep data fresh across Mumbai. Learn more on our{' '}
              <Link to="/data">Data &amp; Provenance</Link> page.
            </p>
          </div>

          <div className={styles.actions}>
            <Link to="/app" className={styles.buttonPrimary}>
              Explore the App ↗
            </Link>
            <Link to="/data" className={styles.buttonOutline}>
              Data Methodology
            </Link>
            <Link to="/legal" className={styles.buttonOutline}>
              Legal Disclaimers
            </Link>
          </div>
        </section>
      </article>
    </PageLayout>
  );
};

export default About;
