'use client';

import { useEffect, useState } from 'react';
import Image from 'next/image';
import type { PublicPsychologist } from '@/lib/psychologists';
import { EXPERIENCE_OPTIONS } from '@/lib/psychologist-profile';

export function PsychologistSelector({value,onChange,onNameChange}:{value:string;onChange:(value:string)=>void;onNameChange:(name:string)=>void}) {
  const [people,setPeople] = useState<PublicPsychologist[]>([]);
  const [state,setState] = useState<'loading'|'ready'|'error'>('loading');
  const [retry,setRetry] = useState(0);
  useEffect(()=>{
    const controller = new AbortController();
    setState('loading');
    fetch('/api/psychologists',{signal:controller.signal,cache:'no-store'})
      .then(async response=>{if(!response.ok) throw new Error(); return response.json();})
      .then(result=>{setPeople(result.psychologists);setState('ready');})
      .catch(()=>{if(!controller.signal.aborted)setState('error');});
    return ()=>controller.abort();
  },[retry]);
  function choose(id:string,name:string){onChange(id);onNameChange(name);}
  return <fieldset className="step" id="s-psychologist"><legend><h2>Who would you like to meet?</h2></legend>
    <p className="hint">Choose a psychologist, or let our practice team help you find the right fit.</p>
    <div className="choices psychologist-choices">
      <label className="choice"><input type="radio" name="psychologist_id" value="" checked={!value} onChange={()=>choose('','Practice team')} /><b>Help me find the right fit</b><span>Your request goes to our practice team.</span></label>
      {people.map(person=><label className="choice psychologist-choice" key={person.id}><input type="radio" name="psychologist_id" value={person.id} checked={value===person.id} onChange={()=>choose(person.id,person.full_name)} />{person.photo_url && <Image src={person.photo_url} width={64} height={64} alt="" unoptimized className="psychologist-choice-photo" />}<b>{person.full_name}</b>{person.specialisation && <span className="psychologist-specialisation">{person.specialisation} · {EXPERIENCE_OPTIONS.find(option=>option.value===person.experience_band)?.label || 'Psychologist'}</span>}<span>{person.bio || 'Psychologist · Manoyuti'}</span></label>)}
    </div>
    {state==='loading'&&<p className="hint" role="status">Loading psychologists…</p>}
    {state==='error'&&<p className="booking-error" role="status">We couldn’t load the psychologist list. You can book with our practice team, or <button type="button" className="psychologist-retry" onClick={()=>setRetry(n=>n+1)}>try the list again</button>.</p>}
  </fieldset>;
}
