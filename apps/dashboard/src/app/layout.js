import "../index.css";

export const metadata = {
  title: "Lumio Finance | Member Dashboard",
  description:
    "Your Lumio member space for finance options, application progress and financial insights.",
};

export const viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#F8FAFC",
};

export default function RootLayout({ children }) {
  return (
    <html lang="en-AU">
      <head>
        {/* Live settings (API address), written per environment at deploy. The shipped file is empty: the demo. */}
        <script src="./lumio-config.js" />
      </head>
      <body>
        <div id="root" className="min-h-dvh bg-lumio-mist">
          {children}
        </div>
      </body>
    </html>
  );
}
