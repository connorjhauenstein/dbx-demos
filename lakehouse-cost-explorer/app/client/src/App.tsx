import { createBrowserRouter, Navigate, RouterProvider, useLocation } from 'react-router';
import { AppShell } from './shell/AppShell';
import { NotFound } from './pages/NotFound';
import { OverviewPage } from './pages/OverviewPage';
import { ExplorePage, QueriesPage, SetupPage, TablesPage } from './pages/loaders';

/** Old bookmarks (/tag, /resource) land on Explore with their range and focus intact. */
function ToExplore() {
  const { search } = useLocation();
  return <Navigate to={{ pathname: '/explore', search }} replace />;
}

const router = createBrowserRouter([
  {
    element: <AppShell />,
    children: [
      { index: true, element: <OverviewPage /> },
      { path: 'explore', element: <ExplorePage /> },
      { path: 'queries', element: <QueriesPage /> },
      { path: 'tables', element: <TablesPage /> },
      { path: 'setup', element: <SetupPage /> },
      { path: 'tag', element: <ToExplore /> },
      { path: 'resource', element: <ToExplore /> },
      { path: '*', element: <NotFound /> },
    ],
  },
]);

export default function App() {
  return <RouterProvider router={router} />;
}
