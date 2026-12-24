import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import './ui/fonts.css';
import './styles.css';
import './ui/arcade.css';

const root = document.getElementById('root');
if (!root) throw new Error('Missing React root element.');

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
