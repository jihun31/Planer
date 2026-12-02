import React from 'react';
import { createRoot } from 'react-dom/client';
import { NotesWorkspace } from '../../src/components/notes/NotesWorkspace.jsx';
import '../../src/styles/app.css';
import '../../src/styles/notes.css';

const library = {
  uid: 'test-user',
  notes: [],
  pageNotes: [],
  folders: [],
  counts: { all: 0 },
  loading: false,
  error: new Error('offline'),
  retry: () => {},
  create: async () => 'n1',
  setView: () => {},
};

createRoot(document.getElementById('root')).render(
  <NotesWorkspace library={library} renderEditor={() => null} />,
);
