import { IonSpinner } from '@ionic/react';

export default function FullPageLoader() {
    return (
        <div className="flex items-center justify-center h-screen w-full">
            <IonSpinner name="crescent" aria-label="Loading" />
        </div>
    );
}
