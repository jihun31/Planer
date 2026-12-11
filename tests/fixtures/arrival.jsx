import React from 'react';
import { createRoot } from 'react-dom/client';
import ArrivalTab from '../../src/components/tabs/ArrivalTab.jsx';
import '../../src/styles/index.js';

createRoot(document.getElementById('root')).render(<ArrivalTab uid="arrival-user" />);
