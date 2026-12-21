import React, { useEffect, useRef, useState } from "react";
import { CheckCircle2, Send } from "lucide-react";
import Sheet from "../ui/Sheet";

const INITIAL = { name: "", email: "", title: "", details: "" };

export default function FeatureRequestModal({ isOpen, onClose }) {
  const [form, setForm] = useState(INITIAL);
  const [submitted, setSubmitted] = useState(false);
  const timerRef = useRef(null);

  useEffect(
    () => () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    },
    [],
  );

  const update = (key) => (event) =>
    setForm((prev) => ({ ...prev, [key]: event.target.value }));

  const handleClose = () => {
    if (timerRef.current) clearTimeout(timerRef.current);
    onClose?.();
    setSubmitted(false);
    if (submitted) setForm(INITIAL);
  };

  const handleSubmit = (event) => {
    event.preventDefault();
    const subject = encodeURIComponent(`Feature Request: ${form.title}`);
    const body = encodeURIComponent(
      `Hi,

I'd like to request a new feature for Music Practice Lab:

Feature: ${form.title}

Details:
${form.details}

User Info:
Name: ${form.name}
Email: ${form.email}

Thanks!`,
    );
    const mailtoLink = `mailto:adhikariakasushant@gmail.com?subject=${subject}&body=${body}`;
    window.open(mailtoLink);
    setSubmitted(true);
    timerRef.current = setTimeout(() => {
      timerRef.current = null;
      onClose?.();
      setSubmitted(false);
      setForm(INITIAL);
    }, 1800);
  };

  return (
    <Sheet
      open={isOpen}
      onClose={handleClose}
      variant="modal"
      title={submitted ? "Thanks for the idea" : "Request a feature"}
      subtitle={
        submitted
          ? "Your email app should open with everything filled in."
          : "Tell us what would make your practice sessions better."
      }
      footer={
        submitted ? (
          <button type="button" className="mpl-btn primary" onClick={handleClose}>
            Done
          </button>
        ) : (
          <>
            <button type="button" className="mpl-btn ghost" onClick={handleClose}>
              Cancel
            </button>
            <button
              type="submit"
              form="mpl-feature-form"
              className="mpl-btn primary"
            >
              <Send size={15} />
              Send email
            </button>
          </>
        )
      }
    >
      {submitted ? (
        <div className="fr-success">
          <div className="fr-success-icon">
            <CheckCircle2 size={26} />
          </div>
          <h3>Opening your email app…</h3>
          <p>
            If nothing opens, email your idea directly to adhikariakasushant@gmail.com.
          </p>
        </div>
      ) : (
        <form id="mpl-feature-form" className="fr-form" onSubmit={handleSubmit}>
          <div className="fr-grid">
            <div className="mpl-field">
              <label className="mpl-label" htmlFor="fr-name">
                Your name
              </label>
              <input
                id="fr-name"
                className="mpl-input"
                value={form.name}
                onChange={update("name")}
                placeholder="e.g. Victor Wooten"
                required
              />
            </div>
            <div className="mpl-field">
              <label className="mpl-label" htmlFor="fr-email">
                Email
              </label>
              <input
                id="fr-email"
                type="email"
                className="mpl-input"
                value={form.email}
                onChange={update("email")}
                placeholder="you@example.com"
                required
              />
            </div>
          </div>
          <div className="mpl-field">
            <label className="mpl-label" htmlFor="fr-title">
              Feature title
            </label>
            <input
              id="fr-title"
              className="mpl-input"
              value={form.title}
              onChange={update("title")}
              placeholder="Short summary of the feature"
              required
            />
          </div>
          <div className="mpl-field">
            <label className="mpl-label" htmlFor="fr-details">
              Details
            </label>
            <textarea
              id="fr-details"
              className="mpl-input"
              rows={5}
              value={form.details}
              onChange={update("details")}
              placeholder="Describe what you'd like to see and how it would help your practice…"
              required
            />
          </div>
        </form>
      )}
    </Sheet>
  );
}
