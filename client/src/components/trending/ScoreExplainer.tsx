// ScoreExplainer — "How the score works", in plain language (spec 2.22).
import { RATINGS, RATING_LABEL, RATING_SCORE } from '@wolfiehood/shared';

const points = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '0');

export default function ScoreExplainer() {
  return (
    <section className="card panel score-explainer" aria-labelledby="score-title">
      <h2 id="score-title">How the score works</h2>
      <p>
        Every published list rates its stocks. Your <strong>current opinion</strong> of a stock is the rating you gave it
        in your most recently published list that includes it.
      </p>
      <p>
        Publishing a new list replaces your opinions of only the stocks in it. Your older opinions of other stocks still count.
      </p>
      <p>
        A stock&apos;s <strong>score</strong> adds up every investor&apos;s current opinion:
      </p>
      <ul className="rating-points">
        {RATINGS.map((r) => (
          <li key={r}>
            <span>{RATING_LABEL[r]}</span>
            <span className={`num ${RATING_SCORE[r] > 0 ? 'up' : RATING_SCORE[r] < 0 ? 'down' : ''}`}>{points(RATING_SCORE[r])}</span>
          </li>
        ))}
      </ul>
      <p>
        <strong>Investors</strong> is how many people have an opinion of the stock. <strong>Bullish</strong> counts Buy and
        Strong Buy; <strong>Bearish</strong> counts Sell and Strong Sell.
      </p>
      <p>
        Drafts never count. If someone deletes a list, their opinion of each stock in it goes back to the one in their next
        most recent published list that includes it, if any. Ties are listed in alphabetical order of symbol.
      </p>
      <p className="muted">
        This is a popularity ranking of opinions, not financial advice.
      </p>
    </section>
  );
}
