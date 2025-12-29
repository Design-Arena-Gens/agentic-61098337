import TextToVideoGenerator from "@/components/TextToVideoGenerator";

export default function Home() {
  return (
    <main className="page">
      <div className="hero">
        <h1>Text to Video Generator</h1>
        <p>
          Transform your storyboards and creative ideas into dynamic motion using a
          browser-based, AI-inspired workflow. Describe your vision, fine-tune
          motion parameters, and export a ready-to-share video.
        </p>
      </div>
      <TextToVideoGenerator />
      <section className="explainer">
        <h2>How it works</h2>
        <ol>
          <li>Craft a descriptive prompt that captures the mood and motion you want.</li>
          <li>Adjust timing, pacing, and visual intensity to suit your narrative.</li>
          <li>Generate, review the preview, and export the clip as a WebM video.</li>
        </ol>
      </section>
    </main>
  );
}
