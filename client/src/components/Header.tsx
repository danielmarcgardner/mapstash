import { useState } from "react";
import { IonButton, IonButtons, IonHeader, IonIcon, IonItem, IonList, IonMenuButton, IonPopover, IonSearchbar, IonTitle, IonToolbar } from "@ionic/react";
import { add, logOutOutline } from "ionicons/icons";
import { useDispatch } from 'react-redux';
import { useNavigate } from 'react-router-dom';
import { useGetCurrentUserQuery, useLogoutMutation } from '../state/api/authApi';
import { endSession } from '../state/api/baseApi';
import { LOGIN } from '../constants/routes';
import { SIDEBAR_MENU } from '../constants/menus';

type Props = { onAddPlace: () => void };

const Header = ({ onAddPlace }: Props) => {
    const { data: currentUser } = useGetCurrentUserQuery();
    const [logout] = useLogoutMutation();
    const dispatch = useDispatch();
    const navigate = useNavigate();
    // The click event anchors the popover under the account button.
    const [accountEvent, setAccountEvent] = useState<Event | undefined>();
    const accountOpen = accountEvent !== undefined;

    // charAt returns '' for an empty name, so a blank profile shows '?' rather than "undefined".
    const userInitials = currentUser
        ? `${currentUser.first_name.charAt(0)}${currentUser.last_name.charAt(0)}`.toUpperCase() || '?'
        : '??';

    const handleLogout = async () => {
        setAccountEvent(undefined);
        try {
            await logout().unwrap(); // revokes the token on the server
        } catch {
            // The local session still ends if the server call fails.
        } finally {
            endSession(dispatch);
            navigate(LOGIN);
        }
    };

    return (
        <IonHeader>
            <IonToolbar>
                <IonButtons slot="start">
                    {/* Shown only when the split pane has collapsed the sidebar into a menu (phones). */}
                    <IonMenuButton menu={SIDEBAR_MENU} autoHide />
                </IonButtons>
                <IonTitle>MapStash</IonTitle>
                <div slot="end" className="hidden md:block w-64">
                    {/* Search isn't built yet; it stays visible but disabled, as before. */}
                    <IonSearchbar placeholder="Search places" disabled />
                </div>
                <IonButtons slot="end">
                    <IonButton fill="solid" color="primary" onClick={onAddPlace}>
                        <IonIcon slot="start" icon={add} />
                        Add place
                    </IonButton>
                    <IonButton aria-label="Account menu" onClick={e => setAccountEvent(e.nativeEvent)}>
                        <span className="flex items-center justify-center w-8 h-8 rounded-full bg-cyan-100 text-cyan-800 text-sm font-semibold">
                            {userInitials}
                        </span>
                    </IonButton>
                </IonButtons>
                <IonPopover isOpen={accountOpen} event={accountEvent} onDidDismiss={() => setAccountEvent(undefined)}>
                    <IonList lines="none">
                        <IonItem button detail={false} onClick={handleLogout}>
                            <IonIcon slot="start" icon={logOutOutline} />
                            Log out
                        </IonItem>
                    </IonList>
                </IonPopover>
            </IonToolbar>
        </IonHeader>
    );
};

export default Header;
