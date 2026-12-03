import { useState } from "react";
import { IonAlert, IonButton, IonButtons, IonChip, IonContent, IonHeader, IonInput, IonModal, IonTitle, IonToolbar } from "@ionic/react";
import { useDeleteTagMutation, useUpdateTagMutation } from "../state/api/tagApi";
import { errorMessage } from "../state/api/errorMessage";
import { readableOn } from "../tagColors";
import type { Tag } from "../types/tag";

type Props = { tag: Tag; onClose: () => void; onDeleted: (id: number) => void };

const TagEditor = ({ tag, onClose, onDeleted }: Props) => {
    const [updateTag, { isLoading: saving }] = useUpdateTagMutation();
    const [deleteTag] = useDeleteTagMutation();
    const [name, setName] = useState(tag.name);
    const [color, setColor] = useState(tag.color);
    const [confirming, setConfirming] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const save = async (event?: React.FormEvent) => {
        event?.preventDefault();
        if (!name.trim()) return setError("Name is required");
        setError(null);
        try {
            await updateTag({ id: tag.id, name: name.trim(), color }).unwrap();
            onClose();
        } catch (err) {
            setError(errorMessage(err, "Couldn't save the tag."));
        }
    };

    const remove = async () => {
        setError(null);
        try {
            await deleteTag(tag.id).unwrap();
            onDeleted(tag.id);
            onClose();
        } catch (err) {
            setError(errorMessage(err, "Couldn't delete the tag."));
        }
    };

    return (
        <IonModal isOpen onDidDismiss={onClose} aria-label="Edit tag">
            <IonHeader>
                <IonToolbar>
                    <IonButtons slot="start"><IonButton onClick={onClose}>Cancel</IonButton></IonButtons>
                    <IonTitle>Edit tag</IonTitle>
                </IonToolbar>
            </IonHeader>
            <IonContent className="ion-padding">
                <form onSubmit={save} className="flex flex-col gap-3">
                    <IonInput label="Name" labelPlacement="stacked" fill="outline" value={name} onIonInput={e => setName(e.detail.value ?? "")} />
                    <label className="flex items-center gap-2 text-sm">
                        <input type="color" aria-label="Color" value={color} onChange={e => setColor(e.target.value)} className="w-10 h-8 cursor-pointer" />
                        {/* A preview of the tag as it will look in the sidebar and on places. */}
                        <IonChip className="m-0 text-xs" style={{ backgroundColor: color, color: readableOn(color) }}>{name || tag.name}</IonChip>
                    </label>
                    {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
                    <div className="flex justify-between">
                        <IonButton fill="clear" color="danger" onClick={() => setConfirming(true)}>Delete</IonButton>
                        <IonButton onClick={() => save()} disabled={saving}>Save</IonButton>
                    </div>
                </form>
                <IonAlert
                    isOpen={confirming}
                    header="Delete this tag?"
                    message="It's removed from every place that has it."
                    onDidDismiss={() => setConfirming(false)}
                    buttons={[{ text: 'Cancel', role: 'cancel' }, { text: 'Delete', role: 'destructive', handler: () => { remove(); } }]}
                />
            </IonContent>
        </IonModal>
    );
};

export default TagEditor;
