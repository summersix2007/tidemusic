import React from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/manrope';
import '@fontsource-variable/noto-sans-sc';
import './mobile/mobile.css';
import MobileApp from './mobile/MobileApp';

createRoot(document.getElementById('root')).render(<MobileApp />);
