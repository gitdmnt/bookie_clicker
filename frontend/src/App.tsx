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

const MainApp = () => {
  const [page, setPage] = useHistoryPage();
  const [book, setBook] = usePersistedBook();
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
  return (
    <div className="min-h-screen bg-gradient-to-br from-nb-pink-50 via-white to-nb-yellow/20 flex flex-col md:pl-20">
      {pages[page]}
      <div className="h-20 md:hidden"></div>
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
        path="/"
        element={
          <ProtectedRoute>
            <MainApp />
          </ProtectedRoute>
        }
      />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

export default App;

