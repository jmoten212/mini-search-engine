import { useRef, useState } from 'react';
import Answer from './components/Answer.jsx';
import StarField from './components/stars/StarField.jsx';
import RepoLink from './components/repo-link/RepoLink.jsx';
// import WarpSpeed from './components/stars/StarWarpSpeed.jsx';

const API_URL = import.meta.env.VITE_API_URL ?? '';

async function askServer(question) {
  const response = await fetch(`${API_URL}/answer?q=${encodeURIComponent(question)}`);

  if (response.status === 429) {
    const body = await response.json().catch(() => null);
    throw new Error(body?.error ?? 'Too many requests. Please wait a moment and try again.');
  }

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
  const starsRef = useRef(null);

  async function handleSubmit(event) {
    event.preventDefault();
    const trimmed = question.trim();
    if (!trimmed || loading) return;

    setLoading(true);
    setError('');
    setResult(null);
    starsRef.current?.start();

    try {
      setResult(await askServer(trimmed));
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
      starsRef.current?.stop();
    }
  }

  // Enter submits form - Shift+Enter creates a newline
  function handleKeyDown(event) {
    if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return;

    event.preventDefault();
    event.currentTarget.form.requestSubmit();
  }

  function handleChange(event) {
    const textarea = event.target;
    setQuestion(textarea.value);
    textarea.style.height = 'auto';
    textarea.style.height = `${textarea.scrollHeight}px`;
  }

  return (
    <>
      {/* <WarpSpeed ref={starsRef} /> */}
      <StarField />
      <main className="app">
        <h1>Ask about the Stars</h1>

        <form onSubmit={handleSubmit}>
          <div className="input-box">
            <textarea
              value={question}
              onChange={handleChange}
              onKeyDown={handleKeyDown}
              placeholder="Type your question..."
              rows={1}
            />
            <button type="submit" disabled={loading || !question.trim()}>
              {loading ? 'Thinking...' : 'O'}
            </button>
          </div>
        </form>

        {error && <p className="error">{error}</p>}

        {result?.answer && <Answer answer={result.answer} />}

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
        <RepoLink />
      </main>
    </>
  );
}
