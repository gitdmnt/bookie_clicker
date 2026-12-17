import { Navigate, Route, Routes } from "react-router-dom";
import MenuBar from "@/components/MenuBar";
import "./App.css";
import { Bookshelf } from "./pages/bookshelf";
import { Lapnote } from "./pages/lapnote";
import { Stats } from "./pages/stats";
import { Settings } from "./pages/settings";
import { Logbook } from "./pages/logbook";
import { Login } from "./pages/Login";
import { AuthCallback } from "./pages/AuthCallback";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { usePersistedBook } from "@/hooks/usePersistedBook";
import { ProtectedRoute } from "./components/ProtectedRoute";
import { useHistoryPage } from "@/hooks/useHistoryState";
import { useAuth } from "@/contexts/AuthContext";
import { AdminBooks } from "@/pages/admin";

export const MainApp = () => {
  const [page, setPage] = useHistoryPage();
  const [book, setBook] = usePersistedBook();
  const { user } = useAuth();
  const pages = [
    <Lapnote book={book} />,
    <Bookshelf book={book} setBook={setBook} setPage={setPage} />,
    <Logbook book={book} />,
    <ErrorBoundary message="統計ページを表示できませんでした">
      <Stats />
    </ErrorBoundary>,
    <Settings />,
  ];
  const icons = ["fi-rr-edit", "fi-rr-books", "fi-rr-journal-alt", "fi-rr-chart-histogram", "fi-rr-settings"];
  if (user?.isAdmin) {
    pages.push(<AdminBooks onSaved={(updated) => setBook((current) => current?.isbn === updated.isbn ? { ...current, ...updated, createdAt: current.createdAt } : current)} />);
    icons.push("fi-rr-settings-sliders");
  }
  return (
    <div className="min-h-screen grid-paper flex flex-col md:pl-20">
      {pages[page] ?? pages[1]}
      <div className="h-16 md:hidden"></div>
      <MenuBar page={page} setPage={setPage} icons={icons} />
    </div>
  );
};

function App() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/auth/callback" element={<AuthCallback />} />
      <Route
        path="/app"
        element={
          <ProtectedRoute>
            <MainApp />
          </ProtectedRoute>
        }
      />
      {/* / は静的な LP（index.html）で、アプリは /app から下で動く */}
      <Route path="*" element={<Navigate to="/app" replace />} />
    </Routes>
  );
}

export default App;

