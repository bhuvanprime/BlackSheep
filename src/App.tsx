import { BrowserRouter, Routes, Route } from 'react-router-dom';
import { SettingsScreen } from './screens/SettingsScreen';
import { PlayersScreen } from './screens/PlayersScreen';
import { CategoriesScreen } from './screens/CategoriesScreen';
import { PassAndPlayScreen } from './screens/PassAndPlayScreen';
import { ActiveGameScreen } from './screens/ActiveGameScreen';
import { GameOverScreen } from './screens/GameOverScreen';
import { useEffect } from 'react';
import { useGameStore } from './store/useGameStore';
import { fetchSheetCategories } from './sheetWords';

function App() {
  const setBuiltInCategories = useGameStore(s => s.setBuiltInCategories);

  // Load the latest words from the Google Sheet. If it can't be reached
  // (offline, not shared), the app keeps the last saved or bundled words.
  useEffect(() => {
    fetchSheetCategories()
      .then(setBuiltInCategories)
      .catch(err => console.warn('Using saved words; could not load the Google Sheet:', err));
  }, [setBuiltInCategories]);

  return (
    <BrowserRouter basename={import.meta.env.BASE_URL}>
      <Routes>
        <Route path="/" element={<SettingsScreen />} />
        <Route path="/players" element={<PlayersScreen />} />
        <Route path="/categories" element={<CategoriesScreen />} />
        <Route path="/pass" element={<PassAndPlayScreen />} />
        <Route path="/game" element={<ActiveGameScreen />} />
        <Route path="/game-over" element={<GameOverScreen />} />
      </Routes>
    </BrowserRouter>
  );
}

export default App;
