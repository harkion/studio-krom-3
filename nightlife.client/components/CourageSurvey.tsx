'use client';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import './CourageSurvey.css';
import ShareStoryForm from './ShareStoryForm';
import { supabase } from '@/lib/supabase';

export default function CourageSurvey({ onClose }: { onClose: () => void }) {
    const [tab, setTab] = useState<'feedback' | 'story'>('feedback');
    const storyTab = useRef<HTMLButtonElement>(null);
    const dialog = useRef<HTMLDialogElement>(null);
    // Native modal focus handling keeps keyboard and touch interactions inside feedback.
    useEffect(() => {
        const element = dialog.current;
        const previousOverflow = document.body.style.overflow;
        document.body.style.overflow = 'hidden';
        element?.showModal();
        return () => {
            element?.close();
            document.body.style.overflow = previousOverflow;
        };
    }, []);

    const [helped, setHelped] = useState<string | null>(null);
    const [howItHelped, setHowItHelped] = useState('');
    const [tryGoingOut, setTryGoingOut] = useState<string | null>(null);
    const [feedback, setFeedback] = useState('');
    
    const [submitting, setSubmitting] = useState(false);
    const [submitted, setSubmitted] = useState(false);
    const [errorMsg, setErrorMsg] = useState('');

    const isFormValid = Boolean(helped && tryGoingOut);

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setErrorMsg('');

        if (!helped || !tryGoingOut) {
            setErrorMsg('Please answer both multiple-choice questions before submitting.');
            return;
        }

        setSubmitting(true);

        try {
            const { error } = await supabase
                .from('survey_responses')
                .insert([
                    {
                        helped,
                        how_it_helped: howItHelped.trim() || null,
                        try_going_out: tryGoingOut,
                        feedback: feedback.trim() || null,
                    }
                ]);

            if (error) throw new Error(error.message);

            setSubmitted(true);
        } catch (err) {
            if (err instanceof Error) setErrorMsg(err.message);
        } finally {
            setSubmitting(false);
        }
    };

    return createPortal(
        <dialog ref={dialog} className="courage-survey" aria-labelledby="survey-heading"
            onCancel={(event) => { event.preventDefault(); onClose(); }}>
            <div className="survey-content">
                
                {/* Close Button */}
                <button 
                    onClick={onClose}
                    aria-label="Close end-of-loop dialog" type="button" className="survey-close"
                >
                    ✕
                </button>

                <h2 id="survey-heading" className="mb-4 font-serif text-white">You’ve Reached the End of the Loop</h2>
                <div className="survey-tabs" role="tablist" aria-label="End of loop"
                    onKeyDown={(event) => {
                        const next = event.key === 'Home' ? 'feedback' : event.key === 'End' ? 'story'
                            : ['ArrowLeft', 'ArrowRight'].includes(event.key) ? (tab === 'feedback' ? 'story' : 'feedback') : null;
                        if (!next) return;
                        event.preventDefault();
                        setTab(next);
                        dialog.current?.querySelector<HTMLButtonElement>(`#loop-tab-${next}`)?.focus();
                    }}>
                    {(['feedback', 'story'] as const).map((item) => (
                        <button key={item} ref={item === 'story' ? storyTab : undefined}
                            type="button" role="tab" id={`loop-tab-${item}`}
                            aria-controls={`loop-panel-${item}`} aria-selected={tab === item}
                            tabIndex={tab === item ? 0 : -1} onClick={() => setTab(item)}>
                            {item === 'feedback' ? 'Feedback' : 'Share your story'}
                        </button>
                    ))}
                </div>
                <section role="tabpanel" id="loop-panel-feedback" aria-labelledby="loop-tab-feedback" hidden={tab !== 'feedback'}>
                {!submitted ? (
                    <form onSubmit={handleSubmit} className="space-y-6">
                        <div>
                            <p className="text-xs text-slate-400">
                                Your thoughts help us understand how this space supports our community.
                            </p>
                        </div>

                        {errorMsg && (
                            <div className="p-3 bg-red-950/50 border border-red-500/50 rounded-xl text-xs text-red-300">
                                {errorMsg}
                            </div>
                        )}

                        {/* Question 1: Did it help? */}
                        <div>
                            <label className="block text-xs font-bold uppercase tracking-wider mb-2 text-[#7ee0d1]">
                                Did walking through this loop help you feel more at ease?
                            </label>
                            <div className="survey-options">
                                {['Yes', 'Somewhat', 'No'].map((option) => (
                                    <button
                                        type="button"
                                        key={option}
                                        aria-pressed={helped === option}
                                        onClick={() => setHelped(option)}
                                        className={`flex-1 py-3 rounded-xl text-xs font-bold border-2 transition-all ${
                                            helped === option 
                                                ? '!bg-[#7ee0d1] !text-[#102029] !border-white'
                                                : '!bg-slate-800 !border-[#35434f] !text-slate-300 hover:!border-[#7ee0d1]/50'
                                        }`}
                                    >
                                        {option}
                                    </button>
                                ))}
                            </div>
                        </div>

                        {/* Question 2: How did it help? */}
                        <div>
                            <label className="block text-xs font-bold uppercase tracking-wider mb-2 text-[#7ee0d1]">
                                How did it help you? (Optional)
                            </label>
                            <textarea aria-label="How did it help you?"
                                rows={3}
                                value={howItHelped}
                                onChange={(e) => setHowItHelped(e.target.value)}
                                placeholder="Share a few words..."
                                className="w-full bg-[#101820] border border-[#35434f] rounded-xl p-3 text-xs focus:outline-none focus:border-[#7ee0d1]"
                            />
                        </div>

                        {/* Question 3: Will you try going out now? */}
                        <div>
                            <label className="block text-xs font-bold uppercase tracking-wider mb-2 text-[#7ee0d1]">
                                Do you feel more inclined to try going out now?
                            </label>
                            <div className="survey-options">
                                {['Yes', 'Maybe', 'Not really'].map((option) => (
                                    <button
                                        type="button"
                                        key={option}
                                        aria-pressed={tryGoingOut === option}
                                        onClick={() => setTryGoingOut(option)}
                                        className={`flex-1 py-3 rounded-xl text-xs font-bold border-2 transition-all ${
                                            tryGoingOut === option 
                                                ? '!bg-[#7ee0d1] !text-[#102029] !border-white'
                                                : '!bg-slate-800 !border-[#35434f] !text-slate-300 hover:!border-[#7ee0d1]/50'
                                        }`}
                                    >
                                        {option}
                                    </button>
                                ))}
                            </div>
                        </div>

                        {/* Question 4: Website feedback */}
                        <div>
                            <label className="block text-xs font-bold uppercase tracking-wider mb-2 text-[#7ee0d1]">
                                Any feedback about the website or experience?
                            </label>
                            <input
                                aria-label="Website feedback" type="text"
                                value={feedback}
                                onChange={(e) => setFeedback(e.target.value)}
                                placeholder="Tell us what you think..."
                                className="w-full bg-[#101820] border border-[#35434f] rounded-xl p-3 text-xs focus:outline-none focus:border-[#7ee0d1]"
                            />
                        </div>

                        {/* Submit Survey Button */}
                        <button
                            type="submit"
                            disabled={submitting}
                            className="w-full py-3 !bg-[#7ee0d1] hover:!bg-[#66d4c5] disabled:opacity-50 !text-[#102029] font-bold rounded-xl text-xs tracking-wider uppercase transition shadow-md !border-none"
                        >
                            {submitting ? 'Submitting...' : 'Submit Feedback'}
                        </button>
                    </form>
                ) : (
                    /* Thank You View + Share Your Story CTA */
                    <div className="text-center py-6 space-y-6">
                        <div>
                            <h3 className="text-2xl font-serif text-white mb-2">Thank you!</h3>
                            <p className="text-sm text-slate-300">
                                Your voice matters to us and helps make our community safer and more connected.
                            </p>
                        </div>

                        <div className="pt-4 border-t border-[#35434f] space-y-3">
                            <p className="text-xs text-slate-400">Have your own experience to add to the loop?</p>
                            <button type="button" onClick={() => {
                                setTab('story');
                                storyTab.current?.focus();
                            }}
                                className="inline-block w-full py-3 !bg-slate-800 hover:!bg-slate-700 border !border-slate-600 !text-white font-medium rounded-xl text-xs uppercase tracking-wider transition text-center"
                            >
                                Share Your Own Story
                            </button>
                        </div>

                        <button 
                            onClick={onClose}
                            className="text-xs text-slate-500 hover:text-slate-300 underline underline-offset-4 !bg-transparent !border-none"
                        >
                            Close and return
                        </button>
                    </div>
                )}
                </section>
                <section role="tabpanel" id="loop-panel-story" aria-labelledby="loop-tab-story" hidden={tab !== 'story'}>
                    <ShareStoryForm embedded />
                </section>
            </div>
        </dialog>, document.body
    );
}
