import './globals.css';

export const metadata = {
  title: 'Text-to-Video Generator',
  description: 'Generate motion graphics videos from text prompts.'
};

export default function RootLayout({children}) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}

