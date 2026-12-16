import { useState } from 'react';

const API_URL = import.meta.env.VITE_API_URL ?? '';

async function askServer(question) {
  const response = await fetch(`${API_URL}/answer?q=${encodeURIComponent(question)}`);

  if (!response.ok) {
    throw new Error(`Request failed: HTTP ${response.status}. Is the server running (npm start)?`);
  }

  return response.json();
}

export default function App() {
  const [question, setQuestion] = useState('');
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    const trimmed = question.trim();
    if (!trimmed || loading) return;

    setLoading(true);
    setError('');
    setResult(null);

    try {
      setResult(await askServer(trimmed));
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="app">
      <h1>Ask about the Stars</h1>

      <form onSubmit={handleSubmit}>
        <div className="input-box">
          <textarea
            value={question}
            onChange={(event) => setQuestion(event.target.value)}
            placeholder="Type your question..."
            rows={1}
          />
          <button type="submit" disabled={loading || !question.trim()}>
            {loading ? 'Thinking...' : 'O'}
          </button>
        </div>
      </form>

      {error && <p className="error">{error}</p>}

      {result?.answer && (
        <>
          <section className="answer">{result.answer.text}</section>
          <ol className="sources">
            {result.answer.sources.map((source) => (
              <li key={source.number}>
                {source.url ? (
                  <a href={source.url} target="_blank" rel="noreferrer">{source.title}</a>
                ) : (
                  source.title
                )}
              </li>
            ))}
          </ol>
        </>
      )}

      {result && !result.answer && (
        <section className="answer">
          <p>{result.answerError ?? 'No answer was generated.'}</p>
          {result.results.length === 0 ? (
            <p>No matching documents found.</p>
          ) : (
            <ul className="results">
              {result.results.map((item) => (
                <li key={item.id}>
                  <strong>{item.title}</strong>
                  <p>{item.snippet}</p>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </main>
  );
}
