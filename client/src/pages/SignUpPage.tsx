import { IonContent, IonPage } from "@ionic/react";
import SignUpForm from "../components/SignUpForm";
import MapStashLogo from "../assets/mapstash_logo.png";

// IonContent scrolls, so the form stays reachable on short screens; an ion-page on its own doesn't scroll.
const SignUpPage = () => (
    <IonPage>
        <IonContent>
            <div className="flex items-center justify-center min-h-screen bg-gray-100">
                <div className="flex flex-col items-center">
                    <img src={MapStashLogo} alt="MapStash Logo" />
                    <SignUpForm />
                </div>
            </div>
        </IonContent>
    </IonPage>
);

export default SignUpPage;
