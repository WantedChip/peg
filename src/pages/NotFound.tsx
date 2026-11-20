import React from 'react';
import { Link } from 'react-router-dom';
import { PageLayout } from './PageLayout';
import styles from './PageContent.module.css';

export const NotFound: React.FC = () => {
  return (
    <PageLayout>
      <article className={styles.article}>
        <header className={styles.pageHeader}>
          <div className={styles.eyebrow}>
            <span className={styles.eyebrowDot} aria-hidden="true" />
            <span>Error 404 · Venue Not Found</span>
          </div>
          <h1 className={styles.title}>Last Call — Lost in Mumbai?</h1>
          <p className={styles.subtitle}>
            The spot you are looking for does not exist, has relocated, or called it a night.
          </p>
        </header>

        <section className={styles.section}>
          <p className={styles.lead}>
            Looks like you took an unexpected turn down a quiet lane. The link you followed might be
            outdated, or the URL might have a typo. Don&rsquo;t worry—Mumbai&rsquo;s nightlife is still
            waiting for you.
          </p>

          <div className={styles.actions}>
            <Link to="/" className={styles.buttonPrimary}>
              ← Back to Home
            </Link>
            <Link to="/app" className={styles.buttonSecondary}>
              Explore Mumbai App ↗
            </Link>
            <Link to="/about" className={styles.buttonOutline}>
              About PEG
            </Link>
          </div>
        </section>

        <section className={styles.section}>
          <h2 className={styles.sectionTitle}>Helpful Quick Links</h2>
          <div className={styles.grid}>
            <div className={styles.card}>
              <div className={styles.cardEyebrow}>Explore</div>
              <h3 className={styles.cardTitle}>Find Places</h3>
              <p className={styles.cardText}>
                Filter open bars, happy hours, and breweries across 16 Mumbai zones.
              </p>
              <div style={{ marginTop: '16px' }}>
                <Link to="/app" className={styles.prose}>
                  Launch App →
                </Link>
              </div>
            </div>

            <div className={styles.card}>
              <div className={styles.cardEyebrow}>Transparency</div>
              <h3 className={styles.cardTitle}>Our Data Promise</h3>
              <p className={styles.cardText}>
                Learn how we extract and verify hours, prices, and tax math across Mumbai.
              </p>
              <div style={{ marginTop: '16px' }}>
                <Link to="/data" className={styles.prose}>
                  Read Methodology →
                </Link>
              </div>
            </div>
          </div>
        </section>
      </article>
    </PageLayout>
  );
};

export default NotFound;
