import "@fontsource-variable/inter";
import "@fontsource/barlow-condensed/700.css";
import { ArrowRight, X } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { api } from "./live";
import "./style.css";
export type Session = { token: string; user: { name: string; role: string } };
export function Account({
  close,
  done,
}: {
  close: () => void;
  done: (s: Session) => void;
}) {
  const [signup, toggle] = useState(false),
    [err, fail] = useState(""),
    [busy, wait] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    wait(true);
    fail("");
    try {
      const result = await api(
        "auth/" + (signup ? "signup" : "login"),
        Object.fromEntries(new FormData(e.currentTarget)),
      );
      done({ token: "cookie", user: result.user });
    } catch (e: any) {
      fail(e.message);
    } finally {
      wait(false);
    }
  }
  return (
    <dialog ref={dialog} onCancel={close} aria-label="Fan account">
      <button className="close" aria-label="Close" onClick={close}>
        <X />
      </button>
      <h2>{signup ? "Create an account" : "Sign in to Krikbuzz"}</h2>
      <p>Predict overs, join the chat and ask about the match.</p>
      <form onSubmit={submit}>
        {signup && (
          <label>
            Display name
            <input required name="name" maxLength={60} />
          </label>
        )}
        <label>
          Email
          <input required type="email" name="email" autoComplete="email" />
        </label>
        <label>
          Password
          <input
            type="password"
            name="password"
            required
            minLength={12}
            maxLength={128}
            placeholder="At least 12 characters"
            autoComplete={signup ? "new-password" : "current-password"}
          />
        </label>
        <p role="alert">{err}</p>
        <button className="primary" disabled={busy}>
          {signup ? "Create account" : "Sign in"} <ArrowRight />
        </button>
      </form>
      <button
        className="link"
        onClick={() => {
          fail("");
          toggle(!signup);
        }}
      >
        {signup
          ? "Already registered? Sign in"
          : "New to Krikbuzz? Create account"}
      </button>
    </dialog>
  );
}
