import { BrowserRouter, Routes, Route } from "react-router-dom";
import { ThemeProvider } from "./context/ThemeContext";
import { ToastProvider } from "./context/ToastContext";
import { AuthProvider } from "./context/AuthContext";
import ProtectedRoute from "./components/ProtectedRoute";
import AppLayout from "./components/AppLayout";

import LandingPage from "./pages/LandingPage";
import LoginPage from "./pages/LoginPage";
import RegisterPage from "./pages/RegisterPage";
import DashboardPage from "./pages/DashboardPage";
import DocumentsPage from "./pages/DocumentsPage";
import UploadPage from "./pages/UploadPage";
import DocumentPreviewPage from "./pages/DocumentPreviewPage";
import SharedWithMePage from "./pages/SharedWithMePage";
import SharedByMePage from "./pages/SharedByMePage";
import CreateSharePage from "./pages/CreateSharePage";
import AccessHistoryPage from "./pages/AccessHistoryPage";
import SettingsPage from "./pages/SettingsPage";
import PublicSharePage from "./pages/PublicSharePage";
import NotFoundPage from "./pages/NotFoundPage";

function ProtectedPage({ children }) {
  return (
    <ProtectedRoute>
      <AppLayout>{children}</AppLayout>
    </ProtectedRoute>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <ToastProvider>
        <AuthProvider>
          <BrowserRouter>
            <Routes>
              {/* Public Routes */}
              <Route path="/" element={<LandingPage />} />
              <Route path="/login" element={<LoginPage />} />
              <Route path="/register" element={<RegisterPage />} />
              <Route path="/share/:token" element={<PublicSharePage />} />

              {/* Protected Vault Routes */}
              <Route
                path="/dashboard"
                element={
                  <ProtectedPage>
                    <DashboardPage />
                  </ProtectedPage>
                }
              />
              <Route
                path="/documents"
                element={
                  <ProtectedPage>
                    <DocumentsPage />
                  </ProtectedPage>
                }
              />
              <Route
                path="/upload"
                element={
                  <ProtectedPage>
                    <UploadPage />
                  </ProtectedPage>
                }
              />
              <Route
                path="/documents/:id/preview"
                element={
                  <ProtectedPage>
                    <DocumentPreviewPage />
                  </ProtectedPage>
                }
              />
              <Route
                path="/documents/:id"
                element={
                  <ProtectedPage>
                    <DocumentPreviewPage />
                  </ProtectedPage>
                }
              />
              <Route
                path="/shared-with-me"
                element={
                  <ProtectedPage>
                    <SharedWithMePage />
                  </ProtectedPage>
                }
              />
              <Route
                path="/shared-by-me"
                element={
                  <ProtectedPage>
                    <SharedByMePage />
                  </ProtectedPage>
                }
              />
              <Route
                path="/share-link"
                element={
                  <ProtectedPage>
                    <CreateSharePage />
                  </ProtectedPage>
                }
              />
              <Route
                path="/share-link/:documentId"
                element={
                  <ProtectedPage>
                    <CreateSharePage />
                  </ProtectedPage>
                }
              />
              <Route
                path="/history"
                element={
                  <ProtectedPage>
                    <AccessHistoryPage />
                  </ProtectedPage>
                }
              />
              <Route
                path="/documents/:id/history"
                element={
                  <ProtectedPage>
                    <AccessHistoryPage />
                  </ProtectedPage>
                }
              />
              <Route
                path="/settings"
                element={
                  <ProtectedPage>
                    <SettingsPage />
                  </ProtectedPage>
                }
              />
              <Route
                path="/profile"
                element={
                  <ProtectedPage>
                    <SettingsPage />
                  </ProtectedPage>
                }
              />

              {/* 404 Fallback */}
              <Route path="*" element={<NotFoundPage />} />
            </Routes>
          </BrowserRouter>
        </AuthProvider>
      </ToastProvider>
    </ThemeProvider>
  );
}
