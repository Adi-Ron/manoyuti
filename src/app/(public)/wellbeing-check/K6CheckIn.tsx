"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  K6_QUESTIONS,
  K6_RESPONSES,
  scoreK6,
  validateImpactDays,
} from "@/lib/k6";

const EMPTY_IMPACT = {
  change: "",
  unable: "",
  reduced: "",
  visits: "",
  physical: "",
};
export function K6CheckIn() {
  const [phase, setPhase] = useState<"intro" | "questions" | "result">("intro");
  const [index, setIndex] = useState(0);
  const [answers, setAnswers] = useState<(number | null)[]>(
    Array(6).fill(null),
  );
  const [impact, setImpact] = useState(EMPTY_IMPACT);
  const [error, setError] = useState("");
  const [downloadStatus, setDownloadStatus] = useState("");
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    const erase = () => {
      setAnswers(Array(6).fill(null));
      setImpact(EMPTY_IMPACT);
      setIndex(0);
      setError("");
      setPhase("intro");
    };
    const restored = (event: PageTransitionEvent) => {
      if (event.persisted) erase();
    };
    window.addEventListener("pagehide", erase);
    window.addEventListener("pageshow", restored);
    return () => {
      window.removeEventListener("pagehide", erase);
      window.removeEventListener("pageshow", restored);
    };
  }, []);
  useEffect(() => {
    if (phase !== "intro") headingRef.current?.focus();
  }, [phase, index]);
  const answered = answers.filter((answer) => answer !== null).length;
  const result = answered === 6 ? scoreK6(answers) : null;
  const allNone = answers.every((answer) => answer === 0);
  const hasImpact = Object.values(impact).some((value) => value !== "");
  function finish(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (answers[index] === null) {
      setError("Choose the answer that feels closest to your experience.");
      return;
    }
    if (index < 5) {
      setError("");
      setIndex(index + 1);
      return;
    }
    const invalid = !allNone
      ? validateImpactDays(impact.unable, impact.reduced)
      : null;
    if (invalid) {
      setError(invalid);
      return;
    }
    if (
      !allNone &&
      impact.visits !== "" &&
      (!/^\d{1,3}$/.test(impact.visits) || Number(impact.visits) > 999)
    ) {
      setError(
        "Enter a whole number of visits from 0 to 999, or leave it blank.",
      );
      return;
    }
    if (!result) {
      setError("Please answer all six questions.");
      return;
    }
    setError("");
    setDownloadStatus("");
    setPhase("result");
  }
  function clear() {
    window.scrollTo({ top: 0, behavior: "instant" });
    setAnswers(Array(6).fill(null));
    setImpact(EMPTY_IMPACT);
    setIndex(0);
    setError("");
    setPhase("intro");
  }
  async function download() {
    if (!result || downloadStatus === "Preparing PDF…") return;
    setDownloadStatus("Preparing PDF…");
    try {
      const { createK6Report } = await import("@/lib/k6-report");
      const context: [string, string][] = [["Compared with usual", impact.change]];
      if (!allNone) context.push(
        ["Days unable to do normal activities", impact.unable],
        ["Other days with reduced activity", impact.reduced],
        ["Visits to a health professional", impact.visits],
        ["Physical health as the main cause", impact.physical],
      );
      const bytes = await createK6Report(answers, context.filter(([, value]) => value !== ""), new Date().toLocaleDateString("en-IN", {dateStyle: "long"}));
      const url = URL.createObjectURL(new Blob([new Uint8Array(bytes)], {type: "application/pdf"}));
      const link = document.createElement("a");
      link.href = url;
      link.download = "my-wellbeing-check-in.pdf";
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
      setDownloadStatus("PDF prepared. Check your downloads.");
    } catch {
      setDownloadStatus("Your PDF couldn’t be prepared. Please try again.");
    }
  }
  return (
    <section
      className={`home-care k6-page k6-phase-${phase}${phase !== "intro" ? " k6-started" : ""}`}
      aria-labelledby={phase === "result" ? "k6-result-title" : "k6-title"}
    >
      <div className="wrap k6-layout">
        <header className="k6-introduction">
          <Link className="k6-back" href="/booking/">
            ← Back to booking
          </Link>
          <span className="home-care-kicker">A moment to check in</span>
          <h1 id="k6-title">
            How have things
            <br />
            <em>been feeling?</em>
          </h1>
          <p>
            A few quiet questions about the past 30 days. No right or wrong
            answers, and no need to have everything figured out.
          </p>
          <div className="k6-fineprint">
            <div className="k6-privacy">
              <span aria-hidden="true">
                <svg
                  width="20"
                  height="20"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                >
                  <rect x="4" y="10" width="16" height="11" rx="3" />
                  <path d="M8 10V7a4 4 0 0 1 8 0v3M12 15v2" />
                </svg>
              </span>
              <p>
                Your answers stay in this page’s memory. We don’t send them to the
                practice, save them in your browser, or include them in a booking.
              </p>
            </div>
            <p className="k6-note">
              Optional · Around 2 minutes · For adults
              <br />
              The K6 screens for psychological distress. It isn’t a diagnosis or a
              crisis assessment.
            </p>
          </div>
        </header>
        <div className="k6-panel">
          {phase === "intro" && (
            <div className="k6-welcome">
              <span className="k6-welcome-symbol" aria-hidden="true">
                ✳
              </span>
              <h2>A little space for you.</h2>
              <p>
                You’ll answer six questions about how often you’ve felt a
                certain way. You can go back, change an answer or leave whenever
                you want.
              </p>
              <ul>
                <li>Get your score and an explanation immediately.</li>
                <li>Optional follow-up questions add context, not points.</li>
                <li>Choose whether to download a copy for yourself.</li>
              </ul>
              <button
                type="button"
                className="home-care-button"
                onClick={() => setPhase("questions")}
              >
                Start my check-in <span aria-hidden="true">→</span>
              </button>
            </div>
          )}
          {phase === "questions" && (
            <form onSubmit={finish} noValidate>
              <div className="k6-progress-label">
                <span>Question {index + 1} of 6</span>
                <span>{answered} answered</span>
              </div>
              <progress
                className="k6-progress"
                max={6}
                value={answered}
                aria-label={`${answered} of six questions answered`}
              />
              <p className="k6-timeframe">
                During the past 30 days, about how often did you feel…
              </p>
              <fieldset className="k6-question">
                <legend>
                  <h2 ref={headingRef} tabIndex={-1}>
                    {K6_QUESTIONS[index]}
                  </h2>
                </legend>
                <div className="k6-responses">
                  {K6_RESPONSES.map((response) => (
                    <label
                      key={response.value}
                      className={
                        answers[index] === response.value ? "is-selected" : ""
                      }
                    >
                      <input
                        type="radio"
                        name={`k6-question-${index}`}
                        value={response.value}
                        checked={answers[index] === response.value}
                        onChange={() => {
                          setAnswers((previous) =>
                            previous.map((answer, i) =>
                              i === index ? response.value : answer,
                            ),
                          );
                          setError("");
                        }}
                      />
                      <span>{response.label}</span>
                      <span className="k6-radio" aria-hidden="true" />
                    </label>
                  ))}
                </div>
              </fieldset>
              {index === 5 && (
                <details className="k6-impact">
                  <summary>
                    Optional: how these feelings affected daily life
                  </summary>
                  <p>
                    These questions from the K6+ form do not change your K6
                    score. You can leave them blank.
                  </p>
                  <div className="k6-context-field">
                    <label htmlFor="k6-change">
                      Compared with what is usual for you, were these feelings…
                    </label>
                    <select
                      id="k6-change"
                      value={impact.change}
                      onChange={(event) =>
                        setImpact((previous) => ({
                          ...previous,
                          change: event.target.value,
                        }))
                      }
                    >
                      <option value="">Prefer not to answer</option>
                      {[
                        "A lot more often",
                        "Somewhat more often",
                        "A little more often",
                        "About the same as usual",
                        "A little less often",
                        "Somewhat less often",
                        "A lot less often",
                      ].map((value) => (
                        <option key={value}>{value}</option>
                      ))}
                    </select>
                  </div>
                  {allNone ? (
                    <p>
                      You chose “None of the time” for all six questions, so the
                      remaining follow-ups aren’t needed.
                    </p>
                  ) : (
                    <>
                      <div className="k6-impact-days">
                        <div className="k6-context-field">
                          <label htmlFor="k6-unable">
                            Days totally unable to work or do normal activities
                          </label>
                          <input
                            id="k6-unable"
                            type="number"
                            min={0}
                            max={30}
                            step={1}
                            inputMode="numeric"
                            value={impact.unable}
                            onChange={(event) =>
                              setImpact((previous) => ({
                                ...previous,
                                unable: event.target.value,
                              }))
                            }
                          />
                        </div>
                        <div className="k6-context-field">
                          <label htmlFor="k6-reduced">
                            Other days you could do half or less of your usual
                            activities
                          </label>
                          <input
                            id="k6-reduced"
                            type="number"
                            min={0}
                            max={30}
                            step={1}
                            inputMode="numeric"
                            value={impact.reduced}
                            onChange={(event) =>
                              setImpact((previous) => ({
                                ...previous,
                                reduced: event.target.value,
                              }))
                            }
                          />
                        </div>
                      </div>
                      <p className="k6-note">
                        Count different days in these two answers. Together they
                        can add up to 30.
                      </p>
                      <div className="k6-context-field">
                        <label htmlFor="k6-visits">
                          Times you saw a health professional about these
                          feelings
                        </label>
                        <input
                          id="k6-visits"
                          type="number"
                          min={0}
                          max={999}
                          step={1}
                          inputMode="numeric"
                          value={impact.visits}
                          onChange={(event) =>
                            setImpact((previous) => ({
                              ...previous,
                              visits: event.target.value,
                            }))
                          }
                        />
                      </div>
                      <div className="k6-context-field">
                        <label htmlFor="k6-physical">
                          How often were physical health problems the main
                          cause?
                        </label>
                        <select
                          id="k6-physical"
                          value={impact.physical}
                          onChange={(event) =>
                            setImpact((previous) => ({
                              ...previous,
                              physical: event.target.value,
                            }))
                          }
                        >
                          <option value="">Prefer not to answer</option>
                          {K6_RESPONSES.map((value) => (
                            <option key={value.value}>{value.label}</option>
                          ))}
                        </select>
                      </div>
                    </>
                  )}
                </details>
              )}
              {error && (
                <p role="alert" className="k6-error">
                  {error}
                </p>
              )}
              <div className="k6-actions">
                {index > 0 && (
                  <button
                    type="button"
                    className="k6-secondary"
                    onClick={() => {
                      setIndex(index - 1);
                      setError("");
                    }}
                  >
                    ← Previous
                  </button>
                )}
                <button type="submit" className="home-care-button">
                  {index === 5 ? "See my result" : "Next question"}
                  <span aria-hidden="true">→</span>
                </button>
              </div>
              <p className="k6-note">
                Leaving or reloading clears your answers. Nothing is submitted.
              </p>
            </form>
          )}
          {phase === "result" && result && (
            <div
              className="k6-result"
              role="region"
              aria-label="Your K6 result"
            >
              <span className="home-care-kicker">Your private check-in</span>
              <h1 id="k6-result-title" ref={headingRef} tabIndex={-1}>Your wellbeing result</h1>
              <div className="k6-overview">
              <div className="k6-score">
                <span>
                  {result.score}
                  <small> / 24</small>
                </span>
                <p>K6 score · Past 30 days</p>
              </div>
              <p>{result.explanation}</p>
              </div>
              <div className="k6-result-context">
                <strong>A starting point for a conversation.</strong>
                <p>
                  This score doesn’t diagnose a condition, measure every aspect
                  of wellbeing, or assess immediate safety. Interpretation
                  depends on your circumstances and the population being
                  assessed. You can seek support at any score.
                </p>
              </div>
              {hasImpact && (
                <p className="k6-note">
                  Your optional daily-life answers are kept separate and haven’t
                  changed this score.
                </p>
              )}
              <div className="k6-report-tools">
                <div><strong>Your personal copy</strong><p>Your PDF includes your score and answers. Save it somewhere private.</p></div>
                <button type="button" className="home-care-button" onClick={download} disabled={downloadStatus === "Preparing PDF…"}>Download PDF <span aria-hidden="true">↓</span></button>
              </div>
              <p role="status" className="k6-download-status">{downloadStatus}</p>
              <nav className="k6-result-nav" aria-label="After your check-in">
                <Link href="/booking/">Explore therapy plans →</Link>
                <button type="button" className="k6-secondary" onClick={() => { setIndex(0); setPhase("questions"); }}>Review answers</button>
                <button type="button" className="k6-secondary" onClick={clear}>Clear answers &amp; restart</button>
              </nav>
            </div>
          )}
          <details className="k6-source">
            <summary>About this check-in</summary>
            <div className="k6-source-body">
              <p>
                Kessler Psychological Distress Scale (K6). Kessler et al. (2003),{" "}
                <i>Archives of General Psychiatry</i>, 60(2), 184–189. Copyright
                © Ronald C. Kessler, PhD. All rights reserved.
              </p>
              <a
                href="https://rckessler.scholars.harvard.edu/k10-and-k6-scales"
                target="_blank"
                rel="noopener noreferrer"
              >
                About the scale
              </a>
              <span aria-hidden="true"> · </span>
              <a
                href="https://www.hcp.med.harvard.edu/ncs/ftpdir/k6/Scoring_FAQs_K6_K10.pdf"
                target="_blank"
                rel="noopener noreferrer"
              >
                Scoring guidance
              </a>
            </div>
          </details>
        </div>
      </div>
      <div className="wrap">
        <aside className="k6-urgent">
          <span className="k6-urgent-icon" aria-hidden="true">
            <svg
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M10.3 3.9 2.4 17.3A2 2 0 0 0 4.1 20h15.8a2 2 0 0 0 1.7-2.7L13.7 3.9a2 2 0 0 0-3.4 0Z" />
              <path d="M12 9v4" />
              <path d="M12 17h.01" />
            </svg>
          </span>
          <strong>Need urgent help?</strong>
          <p>
            Please don’t rely on this check-in for an emergency. If you feel
            unsafe or need immediate help, contact local emergency services or
            go to your nearest emergency department.
          </p>
        </aside>
      </div>
    </section>
  );
}
