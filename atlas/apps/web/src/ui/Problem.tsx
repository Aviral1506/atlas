import { Component, useEffect, useRef, useState, type ReactNode } from "react";
import { countdown, MOST_LINES, readingTime, type Trouble } from "../trouble.ts";
import { CloseIcon } from "./icons.tsx";

const FADE = 260;

export function Mistakes({ lines = [], hint }: Pick<Trouble, "lines" | "hint">) {
  return (
    <>
      {lines.length === 1 ? <p>{lines[0]}</p> : lines.length > 1 && <ul>{lines.slice(0, MOST_LINES).map((line) => <li key={line}>{line}</li>)}</ul>}
      {lines.length > MOST_LINES && <p>And {lines.length - MOST_LINES} more.</p>}
      {hint && <p>{hint}</p>}
    </>
  );
}

/** Says what went wrong, then leaves by itself. It waits while the pointer or keyboard is on it. */
export function Toast({ trouble, onGone }: { trouble: Trouble; onGone: () => void }) {
  const [leaving, setLeaving] = useState(false);
  const timer = useRef<ReturnType<typeof countdown>>(undefined);

  useEffect(() => {
    setLeaving(false);
    timer.current = countdown(readingTime(trouble), () => setLeaving(true));
    return () => timer.current?.stop();
  }, [trouble]);
  useEffect(() => {
    if (!leaving) return;
    const fade = setTimeout(onGone, FADE);
    return () => clearTimeout(fade);
  }, [leaving, onGone]);

  const hold = () => timer.current?.hold();
  const release = () => timer.current?.release();
  return (
    <div className="toast" role="alert" data-leaving={leaving || undefined} onPointerEnter={hold} onPointerLeave={release} onFocus={hold} onBlur={release}>
      <div className="toast-text">
        <strong>{trouble.title}</strong>
        <Mistakes {...trouble} />
      </div>
      <button className="icon-button" type="button" aria-label="Dismiss" onClick={() => setLeaving(true)}><CloseIcon /></button>
    </div>
  );
}

/** The last resort: says so, rather than leaving a blank page. */
export class CatchAll extends Component<{ children: ReactNode }, { message?: string }> {
  override state: { message?: string } = {};
  static getDerivedStateFromError = (error: unknown) => ({ message: error instanceof Error ? error.message : String(error) });
  override render() {
    if (this.state.message === undefined) return this.props.children;
    return (
      <main>
        <section className="welcome" role="alert">
          <h2>Atlas ran into a problem</h2>
          <div className="welcome-text"><Mistakes lines={[this.state.message]} hint="Your travels are safe in your file." /></div>
          <button className="button primary" type="button" onClick={() => location.reload()}>Reload the page</button>
        </section>
      </main>
    );
  }
}
