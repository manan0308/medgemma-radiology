import React from 'react';
import ReactDOM from 'react-dom/client';

const root = ReactDOM.createRoot(document.getElementById('root'));
const start = ({ default: App }) =>
  root.render(
    <React.StrictMode>
      <App />
    </React.StrictMode>,
  );
if (import.meta.env.DEV && import.meta.env.MODE === 'private') {
  import('./reader/Reader.jsx').then(start);
} else {
  import('./App.jsx').then(start);
}
