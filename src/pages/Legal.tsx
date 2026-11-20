import React from 'react';
import { Link } from 'react-router-dom';
import { PageLayout } from './PageLayout';
import styles from './PageContent.module.css';

export const Legal: React.FC = () => {
  return (
    <PageLayout>
      <article className={styles.article}>
        <header className={styles.pageHeader}>
          <div className={styles.eyebrow}>
            <span className={styles.eyebrowDot} aria-hidden="true" />
            <span>Legal Notices &amp; Disclaimers</span>
          </div>
          <h1 className={styles.title}>Legal &amp; Disclaimers</h1>
          <p className={styles.subtitle}>
            Important regulatory notices, health advisories, open-source licensing, and third-party
            attributions for PEG.
          </p>
        </header>

        <section className={styles.section}>
          <div className={styles.callout}>
            <div className={styles.calloutTitle}>Public Health &amp; Responsible Drinking Notice</div>
            <div className={styles.calloutText}>
              Alcohol consumption is injurious to health. Be responsible, know your limits, and look out
              for your companions. PEG strictly condemns drinking and driving.
            </div>
          </div>

          <div className={styles.prose}>
            <p>
              <strong>Zero Tolerance for Drinking and Driving:</strong> Under Section 185 of the Motor
              Vehicles Act in India, operating any vehicle under the influence of alcohol is a punishable
              criminal offence leading to immediate license suspension, heavy fines, and imprisonment.
              Never drive under the influence. Plan your return trip before you start your evening.
            </p>
            <p>
              <strong>Age of Majority in Maharashtra:</strong> State excise regulations stipulate an age
              threshold of 21 years for mild beer and wine, and 25 years for spirits and hard liquor.
              Permit requirements apply under the Bombay Prohibition Act.
            </p>
            <p>
              <strong>Emergency &amp; Support Contacts (Mumbai):</strong>
            </p>
            <ul>
              <li>Mumbai Police Control Room: 100 / 112</li>
              <li>Emergency Medical &amp; Ambulance Services: 108</li>
              <li>Women Helpline: 1091 / 103</li>
            </ul>
          </div>
        </section>

        <section className={styles.section}>
          <h2 className={styles.sectionTitle}>Independent Project &amp; Trademark Notice</h2>
          <div className={styles.prose}>
            <p>
              PEG is an independent, non-commercial software project created by Soham (WantedChip).
            </p>
            <p>
              All venue titles, commercial logos, beverage brands, cocktail names, and trade marks
              displayed on this site belong entirely to their respective proprietors. Their inclusion on
              PEG serves purely informational, descriptive, and nominative purposes. PEG is not endorsed
              by, partnered with, or sponsored by any establishment or brand listed within the platform.
            </p>
          </div>
        </section>

        <section className={styles.section}>
          <h2 className={styles.sectionTitle}>Open Source Licensing</h2>
          <div className={styles.prose}>
            <p>
              The code powering PEG is open source under the <strong>MIT License</strong>, Copyright
              &copy; 2026 WantedChip.
            </p>
            <p>
              The software is provided free of charge, with permission granted for anyone to use, modify,
              distribute, and deploy copies, subject to preserving the original copyright and permission
              notices. The software is provided without warranty of any kind, express or implied.
            </p>
          </div>
        </section>

        <section className={styles.section}>
          <h2 className={styles.sectionTitle}>Map &amp; Technology Attributions</h2>
          <div className={styles.prose}>
            <p>
              PEG relies on key open initiatives and libraries:
            </p>
            <ul>
              <li>
                <strong>OpenStreetMap:</strong> Geographic coordinates, boundaries, and venue seed data
                are sourced from OpenStreetMap (&copy; OpenStreetMap contributors), distributed under the
                Open Database License (ODbL).
              </li>
              <li>
                <strong>MapLibre GL:</strong> Interactive map visual rendering uses MapLibre GL JS, an
                open-source community fork under the 3-Clause BSD License.
              </li>
              <li>
                <strong>OpenFreeMap:</strong> Vector map tile delivery infrastructure.
              </li>
              <li>
                <strong>Open Typography:</strong> Web font typography provided via Fontsource: Anton
                (Vernon Adams), Inter (Rasmus Andersson), Newsreader (Production Type), and JetBrains
                Mono (JetBrains), each distributed under the SIL Open Font License.
              </li>
            </ul>
          </div>

          <div className={styles.actions}>
            <Link to="/app" className={styles.buttonPrimary}>
              Explore the App ↗
            </Link>
            <Link to="/terms" className={styles.buttonOutline}>
              Terms of Service
            </Link>
            <Link to="/privacy" className={styles.buttonOutline}>
              Privacy Policy
            </Link>
          </div>
        </section>
      </article>
    </PageLayout>
  );
};

export default Legal;
