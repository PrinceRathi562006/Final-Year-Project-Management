import { useEffect, useRef, useState } from "react";
import { Bot, MessageCircle, Send, Sparkles, X } from "lucide-react";
import { axiosInstance } from "../../lib/axios";
import "./HelpAssistant.css";

const commonQuestions = ["How do I submit a proposal?", "Where can I upload project files?", "How do I contact my supervisor?", "How do I organize project tasks?"];
const openingMessage = { role: "assistant", content: "Hi! I can help you find your way around ProjectHub or plan your project. What are you working on?" };

export default function HelpAssistant({ userRole }) {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState([openingMessage]);
  const [question, setQuestion] = useState("");
  const [sending, setSending] = useState(false);
  const listRef = useRef(null);
  const inputRef = useRef(null);

  useEffect(() => { if (open) { inputRef.current?.focus(); listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: "smooth" }); } }, [open, messages, sending]);

  const send = async (text = question) => {
    const value = text.trim();
    if (!value || sending) return;
    setQuestion("");
    setMessages((current) => [...current, { role: "user", content: value }]);
    setSending(true);
    try {
      const response = await axiosInstance.post("/workspace/help", { question: value });
      setMessages((current) => [...current, { role: "assistant", content: response.data?.data?.answer || "I couldn't prepare an answer. Try a common question below." }]);
    } catch {
      const offline = "I can't reach the help service right now. You can still ask about proposals, supervisors, uploads, tasks, meetings, deadlines, groups, or feedback.";
      setMessages((current) => [...current, { role: "assistant", content: offline }]);
    } finally { setSending(false); }
  };

  return <>
    <button className={`help-assistant-trigger${open ? " is-open" : ""}`} type="button" onClick={() => setOpen((value) => !value)} aria-label={open ? "Close help chat" : "Open help chat"} aria-expanded={open} aria-controls="projecthub-help-chat">{open ? <X size={21} /> : <><MessageCircle size={21} /><span>Help</span></>}</button>
    {open && <section className="help-assistant" id="projecthub-help-chat" role="dialog" aria-modal="false" aria-labelledby="help-assistant-title">
      <header className="help-assistant__header"><span className="help-assistant__avatar"><Bot size={20} /></span><div><h2 id="help-assistant-title">ProjectHub help</h2><p><i /> Here to help · {userRole}</p></div><button type="button" onClick={() => setOpen(false)} aria-label="Close help chat"><X size={18} /></button></header>
      <div className="help-assistant__messages" ref={listRef} aria-live="polite">
        {messages.map((message, index) => <div className={`help-assistant__message help-assistant__message--${message.role}`} key={`${index}-${message.role}`}><span>{message.role === "assistant" && <Sparkles size={13} />}{message.content}</span></div>)}
        {sending && <div className="help-assistant__message help-assistant__message--assistant"><span className="help-assistant__typing"><i /><i /><i /></span></div>}
        {messages.length === 1 && <div className="help-assistant__suggestions"><small>COMMON QUESTIONS</small>{commonQuestions.map((item) => <button key={item} type="button" onClick={() => send(item)} disabled={sending}>{item}</button>)}</div>}
      </div>
      <form className="help-assistant__form" onSubmit={(event) => { event.preventDefault(); send(); }}><input ref={inputRef} value={question} onChange={(event) => setQuestion(event.target.value)} placeholder="Ask anything about your project…" maxLength={1200} aria-label="Your question" /><button type="submit" disabled={sending || !question.trim()} aria-label="Send message"><Send size={17} /></button></form>
      <footer>Answers can be a starting point. Check your course guidance.</footer>
    </section>}
  </>;
}
