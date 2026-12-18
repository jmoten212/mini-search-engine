import { useTypewriter } from './useTypewriter.js';

export default function Answer({ answer }) {
  const { shown, done } = useTypewriter(answer.text);

  return (
    <>
      <section className="answer">
        {shown}
        {!done && <span className="cursor" aria-hidden="true" />}
      </section>
      {done && (
        <ol className="sources">
          {answer.sources.map((source) => (
            <li key={source.number}>
              {source.url ? (
                <a href={source.url} target="_blank" rel="noreferrer">{source.title}</a>
              ) : (
                source.title
              )}
            </li>
          ))}
        </ol>
      )}
    </>
  );
}
