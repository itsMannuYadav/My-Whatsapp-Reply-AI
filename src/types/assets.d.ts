// CSS imported by the content script is bundled as a string and injected into its shadow root.
declare module '*.css' {
  const text: string;
  export default text;
}

/** True only in the end-to-end test build (dist-e2e/), where the panel's shadow root is open so tests can reach it. */
declare const __E2E__: boolean;
