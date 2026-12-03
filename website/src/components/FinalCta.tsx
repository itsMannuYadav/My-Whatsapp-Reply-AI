import { GetButton, GhostButton } from './Get';
import { Reveal } from './motion';

export function FinalCta() {
  return (
    <section className="mx-auto max-w-6xl px-5 pt-20">
      <Reveal>
        <div className="aurora relative overflow-hidden rounded-[2rem] border border-line bg-surface px-6 py-16 text-center">
          <h2 className="mx-auto max-w-2xl text-3xl leading-tight font-bold tracking-tight text-balance md:text-5xl">
            Stop staring at <span className="grad-text">“typing…”</span>
          </h2>
          <p className="mx-auto mt-4 max-w-xl text-lg text-muted">Set up in two minutes. Free, private, and it gets better every time you chat.</p>
          <div className="mt-8 flex flex-wrap justify-center gap-3">
            <GetButton size="lg" />
            <GhostButton href="/setup/">Setup guide</GhostButton>
          </div>
        </div>
      </Reveal>
    </section>
  );
}
