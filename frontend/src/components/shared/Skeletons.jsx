/**
 * Skeletons.jsx — Reusable Swiss × Bento Loading Skeletons
 * Provides accessible loading status bars and 3-column Bento card placeholder
 * grids shared across ESN Suite modules while Supabase data initializes.
 */

import { LoaderCircle } from 'lucide-react';

/**
 * Renders a status loading bar above an equal-width Bento skeleton card grid.
 */
export function DirectorySkeleton({
  message,
  cardsCount = 3,
  className = 'landing-bento-directory',
}) {
  const slots = Array.from({ length: cardsCount }, (_, idx) => idx);

  return (
    <section className={className} role="status" aria-live="polite">
      {message && (
        <div className="bento-card workspace-loading-bar">
          <LoaderCircle
            size={16}
            strokeWidth={1.5}
            aria-hidden="true"
            className="auth-spinner"
          />
          <span className="font-mono-label">{message}</span>
        </div>
      )}

      <div className="skeleton-grid" aria-hidden="true">
        {slots.map((slot) => (
          <div key={slot} className="bento-card skeleton-card">
            <div className="skeleton-bar short" />
            <div className="skeleton-bar medium" />
            <div className="skeleton-bar full" />
            <div className="skeleton-bar short" />
          </div>
        ))}
      </div>
    </section>
  );
}

export default DirectorySkeleton;
