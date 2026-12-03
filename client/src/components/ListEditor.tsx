import { useState } from "react";
import { IonAlert, IonButton, IonButtons, IonContent, IonHeader, IonInput, IonModal, IonTitle, IonToolbar } from "@ionic/react";
import { useCreateListMutation, useDeleteListMutation, useUpdateListMutation } from "../state/api/listApi";
import { errorMessage } from "../state/api/errorMessage";
import type { List } from "../types/list";

// Creates a list when `list` is missing; otherwise renames or deletes it.
type Props = { list?: List; onClose: () => void; onDeleted: (id: number) => void };

const ListEditor = ({ list, onClose, onDeleted }: Props) => {
    const [createList, { isLoading: creating }] = useCreateListMutation();
    const [updateList, { isLoading: updating }] = useUpdateListMutation();
    const [deleteList, { isLoading: deleting }] = useDeleteListMutation();
    const [title, setTitle] = useState(list?.title ?? "");
    const [confirming, setConfirming] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const heading = list ? "Edit list" : "New list";

    const save = async (event?: React.FormEvent) => {
        event?.preventDefault();
        if (!title.trim()) return setError("Title is required");
        setError(null);
        try {
            await (list ? updateList({ id: list.id, title: title.trim() }) : createList({ title: title.trim() })).unwrap();
            onClose();
        } catch (err) {
            setError(errorMessage(err, "Couldn't save the list."));
        }
    };

    const remove = async () => {
        if (!list) return;
        setError(null);
        try {
            await deleteList(list.id).unwrap();
            onDeleted(list.id);
            onClose();
        } catch (err) {
            setError(errorMessage(err, "Couldn't delete the list."));
        }
    };

    return (
        <IonModal isOpen onDidDismiss={onClose} aria-label={heading}>
            <IonHeader>
                <IonToolbar>
                    <IonButtons slot="start"><IonButton onClick={onClose}>Cancel</IonButton></IonButtons>
                    <IonTitle>{heading}</IonTitle>
                </IonToolbar>
            </IonHeader>
            <IonContent className="ion-padding">
                <form onSubmit={save} className="flex flex-col gap-3">
                    <IonInput label="Title" labelPlacement="stacked" fill="outline" value={title} onIonInput={e => setTitle(e.detail.value ?? "")} />
                    {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
                    <div className={`flex ${list ? "justify-between" : "justify-end"}`}>
                        {list && <IonButton fill="clear" color="danger" onClick={() => setConfirming(true)}>Delete</IonButton>}
                        <IonButton onClick={() => save()} disabled={creating || updating || deleting}>Save</IonButton>
                    </div>
                </form>
                <IonAlert
                    isOpen={confirming}
                    header="Delete this list?"
                    message="Its places stay on the map."
                    onDidDismiss={() => setConfirming(false)}
                    buttons={[{ text: 'Cancel', role: 'cancel' }, { text: 'Delete', role: 'destructive', handler: () => { remove(); } }]}
                />
            </IonContent>
        </IonModal>
    );
};

export default ListEditor;
