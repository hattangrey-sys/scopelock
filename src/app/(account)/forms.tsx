"use client";
import Link from "next/link";
import { useState } from "react";
import { forgot, logIn, openDemo, recover, reset, signUp } from "./actions";
import { TextField, useAct } from "@/components/ui";

const Card = ({ title, sub, children, foot }: { title: string; sub?: React.ReactNode; children: React.ReactNode; foot?: React.ReactNode }) => (
  <div className="mx-auto w-full max-w-md"><h1>{title}</h1>{sub ? <p className="mt-2 text-soft">{sub}</p> : null}<div className="mt-7">{children}</div>{foot ? <p className="mt-6 text-soft">{foot}</p> : null}</div>);

export function LogIn({ demo }: { demo: boolean }) {
  const [v, setV] = useState({ email: "", password: "" }), { run, busy } = useAct();
  return <Card title="Log in" foot={<>New here? <Link className="link" href="/signup">Create an account</Link></>}>
    <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); void run(() => logIn(v), { to: "/app" }); }}>
      <TextField label="Email" type="email" autoComplete="email" required value={v.email} onChange={(email) => setV({ ...v, email })} /><TextField label="Password" type="password" autoComplete="current-password" required value={v.password} onChange={(password) => setV({ ...v, password })} />
      <button className="btn btn-lime" disabled={busy}>{busy ? "Logging in..." : "Log in"}</button><Link className="link justify-self-start text-sm" href="/forgot">Forgot your password?</Link></form>
    {demo ? <div className="mt-6 border-t pt-5"><DemoButton className="btn btn-line w-full">Look around the demo instead</DemoButton></div> : null}</Card>;
}
export function SignUp() {
  const [v, setV] = useState({ name: "", businessName: "", email: "", password: "" }), { run, busy } = useAct();
  return <Card title="Create your account" sub="Free while we're testing. No card needed." foot={<>Already have one? <Link className="link" href="/login">Log in</Link></>}>
    <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); void run(() => signUp(v), { to: "/onboarding" }); }}>
      <TextField label="Your name" autoComplete="name" required value={v.name} onChange={(name) => setV({ ...v, name })} /><TextField label="Business name" autoComplete="organization" required value={v.businessName} onChange={(businessName) => setV({ ...v, businessName })} />
      <TextField label="Email" type="email" autoComplete="email" required value={v.email} onChange={(email) => setV({ ...v, email })} /><TextField label="Password" type="password" autoComplete="new-password" minLength={10} required value={v.password} onChange={(password) => setV({ ...v, password })} hint="At least 10 characters." />
      <button className="btn btn-lime" disabled={busy}>{busy ? "Creating..." : "Create account"}</button><p className="text-sm text-muted">See <Link className="link" href="/privacy">how your data is stored and shared</Link>.</p></form></Card>;
}
export function Forgot({ ready }: { ready: boolean }) {
  const [email, setEmail] = useState(""), [sent, setSent] = useState(false), { run, busy } = useAct();
  const [byCode, setByCode] = useState(!ready);
  if (byCode) return <Recover ready={ready} onEmail={() => setByCode(false)} />;
  if (sent) return <Card title="Check your email" sub={`If ${email} has an account, a link is on its way. It works for an hour.`} foot={<Link className="link" href="/login">Back to log in</Link>}><span /></Card>;
  return <Card title="Reset your password" foot={<Link className="link" href="/login">Back to log in</Link>}><form className="grid gap-4" onSubmit={async (e) => { e.preventDefault(); if ((await run(() => forgot({ email }), { stay: true })) !== undefined) setSent(true); }}><TextField label="Email" type="email" required value={email} onChange={setEmail} /><button className="btn btn-lime" disabled={busy}>Send the link</button><button type="button" className="link justify-self-start text-sm" onClick={() => setByCode(true)}>Use a recovery code instead</button></form></Card>;
}
function Recover({ ready, onEmail }: { ready: boolean; onEmail: () => void }) {
  const [v, setV] = useState({ email: "", code: "", password: "" }), { run, busy } = useAct();
  return <Card title="Reset your password" sub="Use one of the recovery codes you saved from Settings, Login. This logs you out everywhere else." foot={<Link className="link" href="/login">Back to log in</Link>}>
    <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); void run(() => recover(v), { to: "/app" }); }}>
      <TextField label="Email" type="email" autoComplete="email" required value={v.email} onChange={(email) => setV({ ...v, email })} /><TextField label="Recovery code" required autoComplete="off" autoCapitalize="characters" spellCheck={false} placeholder="ABCD-EFGH-JKMN" value={v.code} onChange={(code) => setV({ ...v, code })} />
      <TextField label="New password" type="password" autoComplete="new-password" minLength={10} required value={v.password} onChange={(password) => setV({ ...v, password })} hint="At least 10 characters." /><button className="btn btn-lime" disabled={busy}>Save and log in</button>
      {ready ? <button type="button" className="link justify-self-start text-sm" onClick={onEmail}>Send me an email link instead</button> : <p className="text-sm text-muted">This server has no email service connected, so it can&apos;t send a reset link.</p>}</form></Card>;
}
export function Reset({ token }: { token: string }) {
  const [password, setPassword] = useState(""), { run, busy } = useAct();
  return <Card title="Choose a new password" sub="This logs you out everywhere else."><form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); void run(() => reset({ token, password }), { to: "/app" }); }}><TextField label="New password" type="password" autoComplete="new-password" minLength={10} required value={password} onChange={setPassword} hint="At least 10 characters." /><button className="btn btn-lime" disabled={busy}>Save and log in</button></form></Card>;
}
export function DemoButton({ className, children }: { className: string; children: React.ReactNode }) {
  const { run, busy } = useAct();
  return <button className={className} disabled={busy} onClick={() => run(() => openDemo({}), { to: "/app" })}>{busy ? "Setting up the demo..." : children}</button>;
}
