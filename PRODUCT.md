# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

One user: Ankit Choudhary, a Chartered Accountant and partner at PHMG & Associates, who also
runs Minenii, guides HoldPoint and his brother Pulkit's e-commerce, and handles litigation. The
app is his private desk — nobody else logs in (single shared password, no roles). He knows every
screen by heart, so the interface is built for an expert, not for a newcomer: density and speed
over labelling and onboarding.

His team — Praveen (CA, execution), Gursimer (support and admin), Sachin (developer), Piyush
(partner), CA Manish, Himanshu, Pulkit, Jitender, Vaibhav, Nitin — never open the app. They
receive tasks and reminders on WhatsApp and reply there; the server reads those replies. Team
members are therefore *subjects* in the interface, never operators of it.

He uses the app heavily on both a phone and a desktop: the phone in short bursts between calls,
at a hearing or in the car, and a laptop at the firm for longer sessions. Neither is the
secondary case; the design has to genuinely adapt rather than favour one.

## Product Purpose

Ankit's working day is made of other people's deadlines. The desk's job is to answer two
questions at any moment: what do I do next, and what is sitting with someone else. It holds his
tasks, his team's tasks, his calendar, and money owed in both directions, and it chases the team
over WhatsApp so he does not have to remember to.

Success is that he opens it between two calls and knows, in one look, what to do and whom to
chase — and that nothing he was told has been lost.

## Positioning

The desk is one half of a WhatsApp loop, and that is the part a neighbouring task app could not
copy. Ankit dictates to it on WhatsApp in English, Hindi or Hinglish and it files the task. It
sends each team task to that person as a normal WhatsApp message, and when they reply "T31 done"
or tap a button, the task closes. The team never installs anything, never logs in, and never
learns a tool — they just get a WhatsApp message from their boss.

## Operating Context

- **The WhatsApp loop is the product's spine.** Outbound: new tasks, morning brief, evening
  wrap, reminder rounds, chases. Inbound: Ankit's own dictated commands, and the team's replies
  (typed, voice-noted, or button taps), which the server parses into task updates.
- **Task codes are addresses.** Every task carries a fixed code — `A12` for Ankit's own, `T95`
  for a team member's. The codes appear in outgoing messages and the team's replies refer to
  them, so the server resolves "T31 done" to one task. Codes are load-bearing, not decoration.
- **Areas** bucket every task: EPC, Ryan, Sudhir, Other clients, Litigation, HoldPoint, Neha
  Enterprises, Minenii, Firm, Money, Personal. Editable by Ankit.
- **The Board** groups work by client/business block and by person.
- **Rituals:** a morning brief and an evening wrap to his own WhatsApp; a reminder round that
  chases each person on a per-person cadence; a Sunday weekly review.
- **Money** runs in two directions — to recover and to pay out — and each entry belongs to a
  book: his own, or one of the businesses (Minenii, PHMG/Firm, and so on).

## Capabilities and Constraints

- Screens: Today, Me, People, Board, Calendar, Money, Setup, plus Glance, All tasks, Messages,
  Summary, Team. All of them stay; none is to be merged away or dropped.
- Every task answers two questions: **whose is it** (Ankit's or a team member's) and **what does
  it take** — a *call* (a call, message or coordination moves it) or *effort* (real work:
  reviewing, drafting, filing, deciding, visiting). This is the organising idea of the product.
- Task states: open, on hold (with a date to check back), waiting on a named person, done.
  Recurring tasks roll to their next date rather than closing.
- Stack is fixed: React host (`client/src`) mounting a single-file vanilla-JS app
  (`client/public/legacy/desk.js` + `desk.css` + `desk-body.html`), an Express + MongoDB server,
  and the WhatsApp Cloud API. No build step or framework for the desk UI itself.
- Data reaches the UI through a `claude.use("db")` shim with live updates; no network calls are
  written by hand in the desk code.
- Installed as a PWA and wrapped for Android. It is a web product; the wrapper does not make it
  native, and it ships no platform-native design language.
- An AI assistant (Claude) parses Ankit's dictation and the team's replies, and suggests
  hand-overs. It is a server capability, not a surface of its own.

## Brand Commitments

- Name: **Ankit Desk**.
- **The WhatsApp wording is binding.** The six lines every outgoing message is built from
  (greeting, opening, asking for one, asking for several, sign-off, chasing) are Ankit's voice to
  his own team and are edited only by him, in Setup. Redesign work does not touch the generated
  message text.
- **Task codes stay fixed and visible** wherever a task is shown.
- **Call vs effort stays** as the organising principle.
- Voice to the team: professional, warm, unhurried Indian business English — "Hi Praveen Ji,"
  and "Ji" honorifics, no slang, no emoji.

## Evidence on Hand

- Real team names, areas, client names and WhatsApp message templates live in the code and in
  `config/main`.
- There is no marketing material, logo, brand palette, typeface licence, photography or
  illustration for this product, and none is to be invented as though it existed.
- Figures on screen (amounts to recover, task counts) come from Ankit's live data. No example
  numbers are to be presented as his.

## Product Principles

1. **Answer the two questions first.** What do I do next, and what is with someone else. Every
   screen earns its place against those two questions.
2. **Complete beats tidy.** A list that hides part of itself is worse than a long list. Never
   clip a row, never silently cap a list; collapse is the user's choice, and opening it shows
   everything.
3. **One expert user, both hands.** No onboarding, no explanatory chrome, no role switching —
   but it must be as good under a thumb on a phone as under a cursor at the desk.
4. **The team's experience is a WhatsApp message.** Anything the interface does for the team is
   judged by the message that arrives on their phone.
5. **Nothing told is lost.** A dictated note, a reply, an amount: it lands somewhere findable,
   or the product has failed at its one job.

## Accessibility & Inclusion

Used one-handed on a phone in daylight and on a desktop over long sessions, so: real tap targets,
text that survives bright light, and no meaning carried by colour alone (call vs effort, late vs
on time, and money in vs out each need a second cue). Honorifics and Hindi/Hinglish input are
part of normal use, so the type must carry Devanagari-adjacent punctuation and the rupee sign
cleanly.
