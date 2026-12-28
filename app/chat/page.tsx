"use client";

import styles from "./ChatComposer.module.css";
import { Fragment, useEffect, useLayoutEffect, useRef, useState } from "react";
import { ChatEmptyState } from "@/components/ChatEmptyState";
import { FormSheet } from "@/components/FormSheet";
import { SavedSpendChips } from "@/components/SavedSpends";
import { FLAGS } from "@/lib/flags";
import { IconMic, IconPlus, IconSend, IconStop } from "@/components/Icons";
import { QuickLogSheet } from "@/components/QuickLogSheet";
import { useAiOff } from "@/lib/ai/useAiOff";
import { emptyState } from "@/lib/chat/emptyState";
import { markChatReturning, useChatEmptyData } from "@/lib/chat/useChatEmptyData";
import { chatTabHref } from "@/lib/chatTabHref";
import { useFeatures } from "@/lib/features/useFeatures";
import { useIsOwner } from "@/lib/useIsOwner";
import { visibleChatTabs } from "@/lib/visibleChatTabs";
import { useRouter } from "next/navigation";
import { ResultCard, type CardHandlers } from "@/components/ResultCard";
import { TalosAvatar } from "@/components/TalosAvatar";
import type { ChatCard, ChatResponse, SaveState } from "@/lib/agent/cards";
import { logicalToday, uid } from "@/lib/date";
import { dataChanged, onActionReverted, showToast, undo, undoCalendarEvent } from "@/lib/undo";
import { receiptOf } from "@/lib/chat/receiptOf";
import { replyGroups } from "@/lib/chat/replyGroups";
import { beginSave } from "@/lib/chat/beginSave";
import { lifecycleOf } from "@/lib/chat/lifecycleOf";
import { openQuestion } from "@/lib/chat/openQuestion";
import { postJson } from "@/lib/chat/postJson";
import { runSave } from "@/lib/chat/runSave";
import { useStickToBottom } from "@/lib/chat/useStickToBottom";
import { PendingQuestionPill } from "@/components/PendingQuestionPill";
import { useDictation } from "@/lib/useDictation";
import { useArchivedTabs } from "@/lib/archivedTabs";
import { CHAT_TABS, tabFromReply, type ChatTab } from "@/lib/tabs";
import { isCancel, isEodTime, isSkip, targetTab, type EodAnswer, type EodQuestion } from "@/lib/eod";
import { LIMITS } from "@/lib/validate";
import { useEodFromHour } from "@/lib/useEodFromHour";
import { loadEodQuestions } from "@/lib/eodData";
import { chatEodCommand } from "@/lib/chatEodCommand";
import { eodButtonShown } from "@/lib/eodButtonShown";
import { EOD_UNAVAILABLE } from "@/lib/EOD_UNAVAILABLE";
import { orderChips } from "@/lib/chipRank";
import { useTopChips } from "@/lib/chipRankData";
import { chatStore, useChat, type Msg } from "@/lib/chatStore";

const tabName = (k: ChatTab) => CHAT_TABS.find((t) => t.key === k)!.label;

export default function ChatPage() {
  // Kept outside this page, so a reply that lands while you're on another tab isn't lost.
  const { msgs, busy } = useChat();
  const { setMsgs } = chatStore;
  const [text, setText] = useState("");
  const [fillFor, setFillFor] = useState<string | null>(null);
  const taRef = useRef<HTMLTextAreaElement>(null);
  const composerRef = useRef<HTMLDivElement>(null);
  const dictation = useDictation(setText, (message) => showToast({ text: message, tone: "error" }));

  // Tab chips: only the tabs this user actually has (unarchived, enabled, non-retired).
  const archived = useArchivedTabs().archived as ReadonlySet<string> | null;
  const owner = useIsOwner();
  const features = useFeatures();
  const chips = visibleChatTabs({ archived, features, owner });
  const composerChips = owner === true ? chips : [];
  // The three you're likeliest to use at this time of day go first (lib/chipRank.ts).
  const top = useTopChips(composerChips.map((c) => c.key));
  const { first, rest } = orderChips(composerChips, top);
  // AI switched off by the owner: chat is Quick log, its rules only, and the + sheet logs the rest.
  const aiOffRaw = useAiOff();
  const aiOff = aiOffRaw === true;
  const enabledTrackers = new Set(chips.map((c) => c.key));
  const emptyData = useChatEmptyData(msgs.length === 0 && !busy && archived !== null && aiOffRaw !== null, {
    weight: enabledTrackers.has("weight"),
    applications: enabledTrackers.has("applications"),
    leetcode: enabledTrackers.has("leetcode"),
    experiences: enabledTrackers.has("experiences"),
    spending: enabledTrackers.has("spending"),
    nutrition: enabledTrackers.has("nutrition"),
    personal: enabledTrackers.has("personal"),
    aiOff,
  });
  const emptyReady = archived !== null && aiOffRaw !== null && emptyData.isNewUser !== null;
  const empty =
    archived !== null && aiOffRaw !== null
      ? emptyState({
          enabledTrackers,
          aiOff,
          isNewUser: emptyData.isNewUser ?? false,
          savedMeals: emptyData.savedMeals,
          customJournals: emptyData.customJournals,
          messages: emptyData.messages,
          personalLastUsed: emptyData.personalLastUsed,
        })
      : null;

  const prefill = (value: string) => {
    if (dictation.listening) dictation.cancel();
    setChosen(null);
    setText(value);
    requestAnimationFrame(() => {
      const ta = taRef.current;
      if (!ta) return;
      ta.focus();
      ta.setSelectionRange(value.length, value.length);
    });
  };
  const router = useRouter();
  const [plusOpen, setPlusOpen] = useState(false);
  const openPlus = (tab?: ChatTab) => (tab && chips.some((c) => c.key === tab) ? router.push(chatTabHref(tab)) : setPlusOpen(true));
  const [chosen, setChosen] = useState<ChatTab | null>(null);
  useEffect(() => {
    if (chosen && !chips.some((c) => c.key === chosen)) setChosen(null);
  }, [archived, features, owner, chosen]);

  // Onboarding's first-log examples open Chat with ?say=<text>: fill the box, then drop it from the URL.
  useEffect(() => {
    if (!FLAGS.onboarding) return;
    const say = new URLSearchParams(location.search).get("say");
    if (!say) return;
    setText(say);
    history.replaceState(history.state, "", "/chat");
    taRef.current?.focus();
  }, []);

  const [day, setDay] = useState(() => logicalToday());
  useEffect(() => chatStore.open(day), [day]);

  // The app can sit open overnight: when it comes back to the foreground on a new
  // day, start fresh. Never mid-conversation, only on return.
  useEffect(() => {
    const check = () => {
      if (document.visibilityState !== "visible") return;
      const now = logicalToday();
      if (now !== day) setDay(now);
    };
    document.addEventListener("visibilitychange", check);
    window.addEventListener("focus", check);
    return () => {
      document.removeEventListener("visibilitychange", check);
      window.removeEventListener("focus", check);
    };
  }, [day]);

  useEffect(() => {
    window.scrollTo({ top: msgs.length > 0 ? document.documentElement.scrollHeight : 0 });
  }, [msgs.length]);
  const chatRef = useRef<HTMLElement>(null);
  useStickToBottom([chatRef, composerRef]);

  // Auto-grow the input and publish the composer height for list padding.
  useLayoutEffect(() => {
    const ta = taRef.current;
    if (ta) {
      ta.style.height = "auto";
      ta.style.height = `${Math.min(ta.scrollHeight, 140)}px`;
    }
    const h = composerRef.current?.offsetHeight ?? 72;
    document.documentElement.style.setProperty("--composer-h", `${h}px`);
  }, [text, chips.length]);

  // The composer also grows when a row appears in it after loading (saved spendings).
  useEffect(() => {
    const el = composerRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => document.documentElement.style.setProperty("--composer-h", `${el.offsetHeight}px`));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const append = (...m: Msg[]) => setMsgs((xs) => [...xs, ...m]);
  const reply = (card: ChatCard): Msg => ({ id: uid(), role: "app", card, ts: Date.now() });

  // Talos "speaks" (one flash) on the card that carries his avatar, when a reply has one.
  const [speaking, setSpeaking] = useState<string | null>(null);
  const speak = (replies: Msg[], after?: string) => {
    if (after) chatStore.resolve(after, replies);
    else append(...replies);
    setSpeaking(replies.find((r) => r.role === "app" && receiptOf(r.card).source === "model")?.id ?? null);
    setTimeout(() => setSpeaking(null), 900);
  };

  // An Undo or Redo from anywhere (the toast's Redo included) keeps the receipts saying what's true.
  useEffect(
    () =>
      onActionReverted(({ actionId, undone }) =>
        setMsgs((xs) => xs.map((m) => (m.role === "app" && m.card.kind === "saved" && m.card.actionId === actionId ? { ...m, card: { ...m.card, undone } } : m))),
      ),
    [setMsgs],
  );
  const setCard = (id: string, fn: (c: ChatCard) => ChatCard) =>
    setMsgs((xs) => xs.map((m) => (m.id === id && m.role === "app" ? { ...m, card: fn(m.card) } : m)));

  // ---- End of day (the owner's alone for now) -------------------------------------------
  // "EOD" asks the owner's questions (Settings > End of day) one at a time, right here,
  // with no server calls. The answers go to /api/eod once, which returns one card to
  // Save EOD or Cancel. "EOD: <a whole paragraph>" skips the questions.
  const [eod, setEod] = useState<{ qs: EodQuestion[]; i: number; answers: EodAnswer[]; askId: string } | null>(null);
  // From the owner's start hour (Settings > End of day; until the 4 AM day change) an EOD
  // button sits at the top right. Checked each minute and whenever the app comes back to the
  // foreground. Until the hour loads, or if it can't, the default (10 PM) applies: typing
  // "EOD" works at any hour anyway.
  const eodFrom = useEodFromHour().hour ?? undefined;
  const [eodTime, setEodTime] = useState(false);
  useEffect(() => {
    const check = () => setEodTime(isEodTime(new Date(), eodFrom));
    check();
    const timer = setInterval(check, 60_000);
    document.addEventListener("visibilitychange", check);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", check);
    };
  }, [eodFrom]);
  const said = (t: string, pending = false): Msg => {
    const m: Msg = { id: uid(), role: "user", text: t, ts: Date.now(), pending };
    append(m);
    return m;
  };
  const ask = (qs: EodQuestion[], i: number, answers: EodAnswer[]) => {
    const m = reply({ kind: "ask", text: qs[i].prompt, step: i + 1, of: qs.length });
    append(m);
    setEod({ qs, i, answers, askId: m.id });
  };
  const startEod = async () => {
    const all = await loadEodQuestions();
    const qs = (all ?? []).filter((q) => q.enabled && !archived?.has(targetTab(q.target)));
    if (!all) return showToast({ text: "Couldn't load your end-of-day questions.", tone: "error" });
    if (!qs.length) return showToast({ text: "No end-of-day questions are on. Turn some on in Settings.", tone: "error" });
    ask(qs, 0, []);
  };
  /** Sends answers (or a one-shot message) to /api/eod; the card lands under `after`. */
  const postEod = async (payload: { answers: EodAnswer[] } | { text: string }, after?: Msg) => {
    chatStore.wait(1);
    const res = await postJson<ChatResponse>("/api/eod", { ...payload, clientMsgId: after?.id ?? uid() });
    chatStore.wait(-1);
    const cards = res?.cards?.length ? res.cards : [{ kind: "failed" } as ChatCard];
    speak(cards.map(reply), after?.id);
  };
  /** The open question's answer; null skips it. The last one sends everything. */
  const answerEod = (t: string | null) => {
    if (!eod) return;
    setCard(eod.askId, (c) => ({ ...c, resolved: t === null ? "skipped" : "answered" }) as ChatCard);
    const q = eod.qs[eod.i];
    const answers = t === null ? eod.answers : [...eod.answers, { target: q.target, text: t, ...(q.target === "custom" ? { questionId: q.id } : {}) }];
    if (eod.i + 1 < eod.qs.length) return ask(eod.qs, eod.i + 1, answers);
    setEod(null);
    // Sent even when everything was skipped: the card still lists today's reminders.
    postEod({ answers: answers.filter((a) => !isSkip(a.text)) });
  };
  const stopEod = () => {
    if (!eod) return;
    setCard(eod.askId, (c) => ({ ...c, resolved: "cancelled" }) as ChatCard);
    setEod(null);
  };

  const send = async () => {
    const t = text.trim();
    if (!t || busy) return;
    markChatReturning();
    dictation.cancel(); // late words must not refill the cleared box
    setText("");
    if (eod) {
      said(t);
      if (isCancel(t)) return stopEod();
      return answerEod(isSkip(t) ? null : t);
    }
    const cmd = chatEodCommand(t, { owner, chosen: !!chosen, aiOff });
    if (cmd?.kind === "unavailable") {
      said(t);
      return speak([reply({ kind: "failed", message: EOD_UNAVAILABLE })]);
    }
    if (cmd?.kind === "start") {
      said(t);
      return startEod();
    }
    if (cmd?.kind === "oneShot") return postEod({ text: cmd.text }, said(t, true));
    // Naming a tab under an open "Where does this go?" sends the original message to that tab.
    const open = chosen ? null : openUnsure();
    const named = open ? tabFromReply(t) : null;
    const prompt = open && named ? promptFor(open.id) : null;
    if (open && prompt) setCard(open.id, (c) => ({ ...c, resolved: "picked" }) as ChatCard);
    // A picked tab chip goes with this one message, then clears.
    const tab = prompt ? named! : (chosen ?? undefined);
    setChosen(null);
    await submit(t, tab, prompt ? { text: prompt.text, fixes: prompt.id } : undefined);
  };

  /**
   * Sends one message. `t` is what the chat shows; `answer` re-sends an earlier message
   * (by its id, `fixes`) to the tab the owner gave under "Where does this go?".
   */
  const submit = async (t: string, tab: ChatTab | undefined, answer?: { text: string; fixes: string }) => {
    const user: Msg = { id: uid(), role: "user", text: t, tab, ts: Date.now(), pending: true };
    append(user);
    chatStore.wait(1);
    const res = await postJson<ChatResponse>("/api/chat", { text: answer ? answer.text : t, clientMsgId: user.id, tab, fixes: answer?.fixes });
    chatStore.wait(-1);
    const cards = res?.cards?.length ? res.cards : [{ kind: "failed" } as ChatCard];
    speak(cards.map(reply), user.id);
    if (cards.some((c) => c.kind === "saved")) dataChanged();
  };

  // Said aloud for screen readers when a save settles: the card that held focus is replaced.
  const [announce, setAnnounce] = useState("");

  /**
   * A question answered: its card shows Saving… until the server answers, then becomes what the
   * server said (settleSave). A second tap while it saves sends nothing (beginSave).
   */
  const save = async (msgId: string, request: NonNullable<SaveState["saving"]>) => {
    let started = false;
    setMsgs((xs) => {
      const next = beginSave(xs, msgId, request);
      started = !!next;
      return next ?? xs;
    });
    if (started) settled(msgId, await runSave(msgId));
  };

  /** After a save settles: data refresh, focus on what replaced the card, and the announcement. */
  const settled = (msgId: string, cards: ChatCard[] | null) => {
    if (cards?.some((c) => c.kind === "saved")) dataChanged();
    const first = cards?.find((c) => c.kind !== "left");
    setAnnounce(!cards ? "Couldn't reach TALOS. Not confirmed." : first ? receiptOf(first).title : "");
    requestAnimationFrame(() => {
      // Focus was on the card's button. Leave it if it's still somewhere; else the question, or what replaced it.
      const active = document.activeElement;
      if (active && active !== document.body && active.isConnected) return;
      const find = (id: string) => document.querySelector<HTMLElement>(`[data-msg-id="${CSS.escape(id)}"]`);
      (find(msgId) ?? find(`${msgId}:0`))?.focus();
    });
  };

  // A reload or closed app mid-save: the card still says Saving…, so send the same request again.
  // A proposal replays its first result and a journal pick fetches its reply: neither writes twice.
  useEffect(() => {
    for (const m of chatStore.msgs()) if (m.role === "app" && lifecycleOf(m.card) === "saving") runSave(m.id).then((cards) => cards && settled(m.id, cards));
  }, [day]);

  // An unanswered "Where does this go?" in the latest reply, if any.
  const openUnsure = () => {
    for (let j = msgs.length - 1; j >= 0 && msgs[j].role === "app"; j--) {
      const m = msgs[j];
      if (m.role === "app" && m.card.kind === "unsure" && !m.card.resolved && !m.card.saving) return m;
    }
    return null;
  };

  // The prompt behind a reply: the last user message before it.
  const promptFor = (id: string) => {
    const i = msgs.findIndex((x) => x.id === id);
    for (let j = i - 1; j >= 0; j--) {
      const x = msgs[j];
      if (x.role === "user") return x;
    }
    return null;
  };

  // Whether another card of the same reply saved something: then Retry would send it all again.
  const replySaved = (id: string) => {
    const i = msgs.findIndex((x) => x.id === id);
    const saved = (j: number) => msgs[j]?.role === "app" && (msgs[j] as Extract<Msg, { role: "app" }>).card.kind === "saved";
    for (let j = i - 1; j >= 0 && msgs[j].role === "app"; j--) if (saved(j)) return true;
    for (let j = i + 1; j < msgs.length && msgs[j].role === "app"; j++) if (saved(j)) return true;
    return false;
  };

  const handlers = (m: Extract<Msg, { role: "app" }>): CardHandlers => {
    const p = m.card.kind === "failed" && m.card.retry !== false && !replySaved(m.id) ? promptFor(m.id) : null;
    return {
      retry: p
        ? () => {
            setText(p.text);
            setChosen(p.tab && chips.some((c) => c.key === p.tab) ? p.tab : null);
            taRef.current?.focus();
          }
        : undefined,
      undo: async () => {
        if (m.card.kind !== "saved") return;
        // A calendar event lives in Google, so its Undo deletes it there; everything else uses the actions log.
        const ok = m.card.googleEvent ? await undoCalendarEvent(m.card.googleEvent) : m.card.actionId && (await undo(m.card.actionId)).status === "done";
        if (ok) setCard(m.id, (c) => ({ ...c, undone: true }) as ChatCard);
      },
      choose: (i) => {
        if (m.card.kind !== "unsure") return;
        save(m.id, { proposalId: m.card.options[i].proposalId });
      },
      save: () => {
        if (m.card.kind !== "warning") return;
        save(m.id, { proposalId: m.card.proposalId });
      },
      edit: () => {
        if (m.card.kind !== "warning" || m.card.saving) return;
        setText(m.card.text);
        setCard(m.id, (c) => ({ ...c, resolved: "edit" }) as ChatCard);
        taRef.current?.focus();
      },
      confirm: () => {
        if (m.card.kind !== "eod" && m.card.kind !== "confirm" && m.card.kind !== "estimate") return;
        save(m.id, { proposalId: m.card.proposalId });
      },
      // Only the EOD question being asked right now can be skipped or stopped.
      eodSkip: eod && m.id === eod.askId ? () => answerEod(null) : undefined,
      eodStop: eod && m.id === eod.askId ? stopEod : undefined,
      saveEod: (ids) => {
        if (m.card.kind !== "eod") return;
        save(m.id, { proposalId: m.card.proposalId, values: { done: ids.join(",") } });
      },
      cancel: () => {
        if ("saving" in m.card && m.card.saving) return;
        setCard(m.id, (c) => (c.kind === "journal_pick" ? { ...c, resolved: "cancelled", receipt: { ...c.receipt, status: "cancelled" } } : ({ ...c, resolved: "cancelled" }) as ChatCard));
        // Nothing was saved: the words go back in the message box, unless something's being typed there.
        const p = m.card.kind === "journal_pick" ? promptFor(m.id) : null;
        if (p && !text.trim()) prefill(p.text);
      },
      pickJournal: m.card.kind === "journal_pick" && promptFor(m.id) ? (key) => save(m.id, { journal: key }) : undefined,
      pickTab: (tab) => {
        const p = promptFor(m.id);
        if (m.card.kind !== "unsure" || !p || busy) return;
        setCard(m.id, (c) => ({ ...c, resolved: "picked" }) as ChatCard);
        submit(p.text, tab, { text: p.text, fixes: p.id });
      },
      tabs: chips,
      fill: () => !("saving" in m.card && m.card.saving) && setFillFor(m.id),
      dismiss: () => setMsgs((xs) => xs.filter((x) => x.id !== m.id)),
      openPlus,
      openable: enabledTrackers,
    };
  };

  // Each of your messages, then the reply's cards together.
  const runs: (Extract<Msg, { role: "user" }> | Extract<Msg, { role: "app" }>[])[] = [];
  for (const m of msgs) {
    const last = runs[runs.length - 1];
    if (m.role === "user") runs.push(m);
    else if (Array.isArray(last)) last.push(m);
    else runs.push([m]);
  }

  const fillMsg = msgs.find((m) => m.id === fillFor);
  const fillCard = fillMsg?.role === "app" && (fillMsg.card.kind === "missing" || fillMsg.card.kind === "estimate") ? fillMsg.card : null;

  const question = openQuestion(msgs, eod?.askId);
  const eodShown = eodButtonShown({ owner, eodTime, interviewing: !!eod, aiOff });
  return (
    <>
      {/* A solid strip behind the status bar, holding EOD when it's shown: the transcript scrolls
          under the strip, so no message, receipt or Undo ever sits beneath the button. */}
      <div className={`chat-top${eodShown ? " has-eod" : ""}`}>
        {eodShown && (
          <button
            type="button"
            className="btn btn-sm btn-primary eod-fab"
            disabled={busy}
            onClick={() => {
              said("EOD");
              startEod();
            }}
          >
            EOD
          </button>
        )}
      </div>
      <main ref={chatRef} className={`chat${eodShown ? " chat-under-fab" : ""}`}>
        {msgs.length === 0 && !busy && (
          emptyReady && empty ? (
            <ChatEmptyState heading={empty.heading} subtext={empty.subtext} pills={emptyData.ready ? empty.pills : []} onPick={prefill} />
          ) : (
            <div className="talos-hello">
              <TalosAvatar size={80} />
            </div>
          )
        )}
        {runs.map((run) => {
          if (!Array.isArray(run)) {
            return (
              <div key={run.id} className="msg-user">
                {run.tab && <span className="msg-tab">{tabName(run.tab)}</span>}
                <span>{run.text}</span>
              </div>
            );
          }
          // Saved receipts as one tight list; TALOS's avatar and name only on a model's reading.
          return replyGroups(run, (m) => m.card).map((g) =>
            g.type === "receipts" ? (
              <div key={g.items[0].id} className="receipt-list">
                {g.items.map((m) => (
                  <ResultCard key={m.id} id={m.id} card={m.card} on={handlers(m)} />
                ))}
              </div>
            ) : receiptOf(g.item.card).source === "model" ? (
              <div key={g.item.id} className={`talos-row${g.talos ? " first" : ""}`} data-msg-id={g.item.id} tabIndex={-1}>
                <span className="holo-slot">{g.talos && <TalosAvatar state={speaking === g.item.id ? "speaking" : "idle"} />}</span>
                <div className="msg-app">
                  {g.talos && <span className="talos-name">TALOS</span>}
                  <ResultCard card={g.item.card} on={handlers(g.item)} />
                </div>
              </div>
            ) : (
              <div key={g.item.id} className="msg-app" data-msg-id={g.item.id} tabIndex={-1}>
                <ResultCard card={g.item.card} on={handlers(g.item)} />
              </div>
            ),
          );
        })}
        {busy && (
          <div className="talos-row first" role="status" aria-label="Talos is working">
            <span className="holo-slot">
              <TalosAvatar state="thinking" />
            </span>
            <div>
              <span className="talos-name">TALOS</span>
              <span className="talos-dots" aria-hidden>
                <span />
                <span />
                <span />
              </span>
            </div>
          </div>
        )}
      </main>

      <div className="composer" ref={composerRef}>
        {question && <PendingQuestionPill key={question.id} id={question.id} title={question.title} />}
        <span className="visually-hidden" role="status" aria-live="polite">
          {announce}
        </span>
        {/* Spending picked: saved spendings as one-tap logs for today (Finances > Spending has the full list). */}
        {chosen === "spending" && !eod && !archived?.has("spending") && <SavedSpendChips />}
        {composerChips.length > 0 && (
          <>
            <p id="chat-tracker-hint" className={styles.trackerHint}>
              {eod ? "Trackers are set by each question." : "Tracker for your next message (optional)"}
            </p>
            <div className="tab-chips" role="group" aria-labelledby="chat-tracker-hint">
              {[...first, ...rest].map((c, i) => (
                <Fragment key={c.key}>
                  {i === first.length && i > 0 && <span className="tab-chips-sep" aria-hidden />}
                  <button
                    type="button"
                    className="tab-chip"
                    aria-pressed={chosen === c.key}
                    disabled={!!eod} // answers go where their question says
                    onClick={() => setChosen((cur) => (cur === c.key ? null : c.key))}
                  >
                    {c.label}
                  </button>
                </Fragment>
              ))}
            </div>
          </>
        )}
        <form
          className={`composer-inner ${styles.composer}`}
          onSubmit={(e) => {
            e.preventDefault();
            send();
          }}
        >
          {aiOff && (
            <button type="button" className="round-btn" aria-label="Log by hand" onClick={() => setPlusOpen(true)}>
              <IconPlus />
            </button>
          )}
          {dictation.supported && (
            <button
              type="button"
              className={`round-btn${dictation.listening ? " listening" : ""}`}
              aria-label={dictation.listening ? "Stop dictation" : "Dictate"}
              aria-pressed={dictation.listening}
              onClick={() => (dictation.listening ? dictation.stop() : dictation.start(text))}
            >
              {dictation.listening ? <IconStop size={18} /> : <IconMic />}
            </button>
          )}
          {/* A tap anywhere on the field (not just the text) focuses it: on iOS the hit area can sit a little off the drawn box. */}
          <div className={`composer-field ${styles.field}`} onClick={(e) => e.target !== taRef.current && taRef.current?.focus()}>
            <textarea
              aria-label="Chat message"
              ref={taRef}
              rows={1}
              value={text}
              placeholder={
                dictation.listening
                  ? "Listening…"
                  : eod
                    ? "Answer, or type skip"
                    : chosen
                      ? `Log to ${tabName(chosen)}`
                      : empty
                        ? empty.placeholder
                        : "Type an entry…"
              }
              enterKeyHint="send"
              autoCapitalize="sentences"
              onChange={(e) => {
                // Typing takes over from dictation, so its next words don't overwrite the edit.
                if (dictation.listening) dictation.cancel();
                setText(e.target.value);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  send();
                }
              }}
            />
          </div>
          <button type="submit" className="round-btn send" aria-label="Send" disabled={!text.trim() || busy}>
            <IconSend />
          </button>
        </form>
      </div>

      {plusOpen && <QuickLogSheet tabs={chips} onClose={() => setPlusOpen(false)} />}
      {fillCard && fillFor && (
        <FormSheet
          title={fillCard.kind === "estimate" ? fillCard.name : fillCard.title}
          fields={
            fillCard.kind === "estimate"
              ? [
                  { name: "calories", label: "Calories", type: "number", optional: true },
                  { name: "protein_g", label: "Protein (g)", type: "number", step: "any", optional: true },
                ]
              : fillCard.missing.map((f) => ({
                  name: f.name,
                  label: f.optional ? `${f.label} (optional)` : f.label,
                  type: f.type ?? ("number" as const),
                  options: f.type === "select" ? ["", ...(f.options ?? [])] : undefined,
                  optional: true,
                  full: f.type === "text",
                }))
          }
          initial={
            fillCard.kind === "estimate"
              ? {
                  calories: Math.round((fillCard.caloriesLow + fillCard.caloriesHigh) / 2),
                  protein_g: Math.round(((fillCard.proteinLow + fillCard.proteinHigh) / 2) * 10) / 10,
                }
              : {}
          }
          validate={(v) => {
            if (fillCard.kind === "estimate") {
              const cal = v.calories, prot = v.protein_g;
              if (typeof cal !== "number" || !Number.isFinite(cal) || cal < 0) return "Calories must be 0 or more.";
              if (cal > LIMITS.foodEstimateMaxCalories) return `Calories can't exceed ${LIMITS.foodEstimateMaxCalories} cal.`;
              if (typeof prot !== "number" || !Number.isFinite(prot) || prot < 0) return "Protein must be 0 or more.";
              if (prot > LIMITS.foodEstimateMaxProtein) return `Protein can't exceed ${LIMITS.foodEstimateMaxProtein} g.`;
              return null;
            }
            return fillCard.missing.some((f) => {
              if (f.optional) return false;
              const x = v[f.name];
              return (f.type ?? "number") === "number" ? x == null || !Number.isFinite(x) : !String(x ?? "").trim();
            })
              ? "Fill in every required field."
              : null;
          }}
          onClose={() => setFillFor(null)}
          onSubmit={(v) => {
            const id = fillFor;
            setFillFor(null);
            save(id, { proposalId: fillCard.proposalId, values: v });
          }}
        />
      )}
    </>
  );
}
