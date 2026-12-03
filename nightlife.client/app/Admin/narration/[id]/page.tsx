"use client";

import { useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { NarrationPanel, useNarration } from "../../NarrationControls";

export default function StoryNarrationPage() {
    const params = useParams<{ id: string }>();
    const storyId = params.id;
    const narration = useNarration(storyId);

    const [audioFile, setAudioFile] = useState<File | null>(null);
    const [uploading, setUploading] = useState(false);
    const [errorMsg, setErrorMsg] = useState("");
    const [successMsg, setSuccessMsg] = useState("");

    const handleCustomAudioSave = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!audioFile || !storyId) return;

        setUploading(true);
        setErrorMsg("");
        setSuccessMsg("");

        try {
            const { data: sessionData } = await supabase.auth.getSession();
            if (!sessionData.session) {
                throw new Error("Sign in to the admin page first.");
            }

            const fileExt = audioFile.name.split(".").pop()?.toLowerCase() || "mp3";
            const fileName = `${Date.now()}-${Math.random()}.${fileExt}`;
            const filePath = `narration/${storyId}/${fileName}`;

            const { error: uploadError } = await supabase.storage
                .from("stories-media")
                .upload(filePath, audioFile, {
                    contentType: audioFile.type || "audio/mpeg",
                });

            if (uploadError) {
                throw new Error("Audio upload failed.");
            }

            const { data: publicUrlData } = supabase.storage
                .from("stories-media")
                .getPublicUrl(filePath);

            const { error: updateError } = await supabase
                .from("stories")
                .update({
                    audio: publicUrlData.publicUrl,
                    audio_status: "ready",
                    voice_id: null,
                })
                .eq("id", storyId);

            if (updateError) {
                throw new Error(updateError.message);
            }

            setAudioFile(null);
            setSuccessMsg("Switched story narration to custom audio file.");
            await narration.refresh();
        } catch (err) {
            if (err instanceof Error) setErrorMsg(err.message);
        } finally {
            setUploading(false);
        }
    };

    return (
        <main className="mx-auto min-h-screen max-w-3xl space-y-6 px-6 py-24 text-[#e6edf3]">
            <Link href="/Admin" className="text-sm text-[#7ee0d1]">
                ← Back to stories
            </Link>
            <h1 className="font-serif text-3xl">Narration for story #{storyId}</h1>

            <NarrationPanel narration={narration} />

            <form
                onSubmit={handleCustomAudioSave}
                className="bg-[#151c24] border border-slate-700/80 rounded-2xl shadow-lg p-6 space-y-5"
            >
                <div>
                    <h2 className="text-lg font-semibold text-white">
                        Use Custom Audio File Instead of AI Voice
                    </h2>
                    <p className="text-xs text-slate-400 mt-1">
                        Upload an audio file to replace the current narration on this story.
                    </p>
                </div>

                {errorMsg && (
                    <div className="p-3 bg-red-950/50 border border-red-500/50 rounded-xl text-xs text-red-300">
                        {errorMsg}
                    </div>
                )}

                {successMsg && (
                    <div className="p-3 bg-emerald-950/40 border border-emerald-500/40 rounded-xl text-xs text-emerald-300">
                        {successMsg}
                    </div>
                )}

                <div>
                    <label className="block text-xs font-semibold text-slate-400 uppercase mb-3">
                        Upload Audio File
                    </label>
                    <input
                        type="file"
                        accept="audio/*,video/mp4,.mp4"
                        disabled={uploading || narration.busy}
                        onChange={(e) => {
                            setAudioFile(e.target.files?.[0] || null);
                            setErrorMsg("");
                            setSuccessMsg("");
                        }}
                        className="w-full text-slate-200 text-sm file:mr-4 file:py-2.5 file:px-5 file:rounded-full file:border-0 file:text-sm file:font-semibold file:bg-slate-700 file:text-white hover:file:bg-slate-600 transition"
                    />
                </div>

                <div className="flex justify-end gap-4 pt-2">
                    <Link
                        href="/Admin"
                        className="px-5 py-2.5 text-sm font-medium text-slate-300 hover:text-white transition"
                    >
                        Cancel
                    </Link>
                    <button
                        type="submit"
                        disabled={!audioFile || uploading || narration.busy}
                        className="bg-[#7ee0d1] hover:bg-[#66d4c5] disabled:bg-[#35434f] border border-transparent disabled:border-slate-600 text-[#102029] disabled:text-slate-400 text-sm font-medium px-6 py-2.5 rounded-full transition"
                    >
                        {uploading ? "Uploading..." : "Save Audio File"}
                    </button>
                </div>
            </form>
        </main>
    );
}