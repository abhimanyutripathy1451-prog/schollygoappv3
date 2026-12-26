import React from 'react';
import {createRoot} from 'react-dom/client';
import {AuthProvider, useAuthStore} from '../src/stores/auth';
import Arena from '../src/views/learning/V2TopicPracticeArena';
import '../src/index.css';

const scope = location.search.includes('chapter') ? {chapter:{code:'C'}} : {topic:{code:'T'}};
function Session() {
    if (useAuthStore().isLoading) return null;
    return <Arena {...scope} apiBase="/api/v2" onBack={()=>{}} onQuizComplete={()=>{}} />;
}

createRoot(document.getElementById('root')!).render(<AuthProvider>
    <Session />
</AuthProvider>);
