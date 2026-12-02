import { IonApp, IonPage, IonRouterOutlet } from '@ionic/react';
import { IonReactRouter } from '@ionic/react-router';
import { Route } from 'react-router-dom';
import Login from './pages/LoginPage';
import Signup from './pages/SignUpPage';
import Dashboard from './pages/DashboardPage';
import ProtectedRoute from './components/ProtectedRoute';

// Ionic's router animates each Route as a page, so protected pages wrap themselves instead of sharing a layout route.
function App() {
  return (
    <IonApp>
      {/* React Router 6 with v7's behaviour, since we came from v7 and will return to it (see README). */}
      <IonReactRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <IonRouterOutlet>
          <Route path="/login" element={<Login />} />
          <Route path="/signup" element={<Signup />} />
          <Route path="/" element={<ProtectedRoute><Dashboard /></ProtectedRoute>} />
          <Route path="*" element={<IonPage>404 Not Found</IonPage>} />
        </IonRouterOutlet>
      </IonReactRouter>
    </IonApp>
  );
}

export default App;
