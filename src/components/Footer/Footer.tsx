import React from 'react';
import { Link } from 'react-router-dom';
import styles from './Footer.module.css';

export const Footer: React.FC = () => {
  const currentYear = new Date().getFullYear();

  return (
    <footer className={styles.footer}>
      <div className="wrap">
        <div className={styles.footerInner}>
          <div className={styles.footerBrand}>
            <span className={styles.brandMark} aria-hidden="true">
              P
            </span>
            <div>
              PEG<small>THE NIGHT GUIDE · WORKING TITLE</small>
            </div>
          </div>
          <div className={styles.footerMeta}>
            A Mumbai-first nightlife discovery &amp; planning concept.
            <br />
            Not an alcohol delivery, retail or booking platform.
          </div>
        </div>
        <nav className={styles.footerNav} aria-label="Site pages">
          <Link to="/about">About</Link>
          <Link to="/data">Data &amp; Provenance</Link>
          <Link to="/privacy">Privacy</Link>
          <Link to="/terms">Terms</Link>
          <Link to="/legal">Legal &amp; Disclaimers</Link>
          <Link to="/app">Launch App</Link>
        </nav>
        <p className={styles.footerDisclaimer}>
          Prices are indicative and may vary by venue. Timings and dry days can change. Please
          confirm with the venue. Drink responsibly; never drink and drive.
        </p>
        <div className={styles.footerBottom}>
          <span>© {currentYear} PEG · Concept preview</span>
          <span>Discover places · Understand your options · Plan your night</span>
        </div>
      </div>
    </footer>
  );
};
