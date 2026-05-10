# AI Nexus: Starship Commander 🚀

![Cover Picture](./cover_pic.png)

Welcome to **AI Nexus: Starship Commander**, a next-generation space combat game powered by AI! This project was built for the **AI Game Week** hackathon.

## 🔗 Links

- **🎮 Play the Game**: [https://aigame-starship-commander.vercel.app/](https://aigame-starship-commander.vercel.app/)
- **📹 Demo Video**: [https://youtu.be/B-wYhy0_ZIg](https://youtu.be/B-wYhy0_ZIg)

## 🤖 How AI is Used

In *AI Nexus: Starship Commander*, Artificial Intelligence isn't just an afterthought—it's the core of the experience:
- **Dynamic Boss Patterns**: The game utilizes the Gemini API to generate unpredictable, complex firing patterns (like earthquake and beam attacks) and erratic boss movements (zigzag patterns) on the fly.
- **Adaptive Difficulty**: The AI analyzes player telemetry and performance to scale the challenge appropriately, ensuring the gameplay feels fresh and challenging every run.
- **Asset Generation**: AI tools were used to assist in the rapid generation of UI components and styling using Lovable.

## 📱 Features

- **Mobile-Ready**: Smooth touch controls and responsive design ensure a seamless experience on mobile browsers (no downloads required!).
- **Rich Aesthetics**: Vibrant neon visuals, engaging micro-animations, and a premium sci-fi UI built with Tailwind CSS and shadcn/ui.
- **Infinite Replayability**: Thanks to AI-generated encounters, no two boss fights are ever exactly the same.

## 🛠️ Technologies Used

- **Frontend**: React, TypeScript, Vite
- **Styling**: Tailwind CSS, shadcn/ui
- **AI Integration**: Google Gemini API (`@google/genai`)
- **Deployment**: Vercel

## 🚀 Running Locally

To run the game on your own machine:

1. Clone the repository:
   ```sh
   git clone <YOUR_GIT_URL>
   cd AIGame
   ```

2. Install dependencies:
   ```sh
   npm install
   ```

3. Add your Gemini API key:
   Create a `.env` file in the root directory and add:
   ```env
   VITE_GEMINI_API_KEY=your_api_key_here
   ```

4. Start the development server:
   ```sh
   npm run dev
   ```

## 🏆 Hackathon Goals

This project is submitted for the **AI Game Week** hackathon (May 3–10, 2026), targeting:
- **Best Game Overall**: A fully playable, addictive space shooter.
- **Best AI Use**: Deep integration of the Gemini API for dynamic gameplay mechanics.
- **Best Mobile Experience**: Optimized specifically for seamless browser play on phones.
- **Best Design**: Premium sci-fi aesthetics and polished UI.
