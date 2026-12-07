import {WalkSettingsStore} from './walk-settings';
import type {CityAudio} from './city-audio';
export class SettingsView {
  readonly dialog=document.getElementById('walk-settings') as HTMLDialogElement;
  private openButton=document.getElementById('settings-open') as HTMLButtonElement;
  constructor(store:WalkSettingsStore,private audio:CityAudio,open:()=>void){
    const byId=<T extends HTMLElement>(id:string)=>document.getElementById(id) as T;
    const volume=byId<HTMLInputElement>('settings-volume'),muted=byId<HTMLInputElement>('settings-muted'),sensitivity=byId<HTMLInputElement>('settings-sensitivity'),quality=byId<HTMLSelectElement>('settings-quality'),preview=byId<HTMLButtonElement>('settings-test');
    const refresh=()=>{const v=store.value;volume.value=String(Math.round(v.volume*100));muted.checked=v.muted;sensitivity.value=String(v.sensitivity);quality.value=v.quality;byId('volume-value').textContent=Math.round(v.volume*100)+'%';byId('sensitivity-value').textContent=v.sensitivity.toFixed(2).replace('.',',')+'×';byId('settings-save-note').textContent=store.available?'Настройки сохраняются в этом браузере.':'Хранилище недоступно. Настройки действуют до закрытия страницы.';byId('settings-audio-status').textContent=audio.status();preview.disabled=v.muted||v.volume===0;};
    store.subscribe(refresh);audio.onStatus(refresh);refresh();this.openButton.disabled=false;
    this.openButton.addEventListener('click',()=>open());
    for(const event of ['input','change']){volume.addEventListener(event,()=>store.update({volume:Number(volume.value)/100},event==='change'));sensitivity.addEventListener(event,()=>store.update({sensitivity:Number(sensitivity.value)},event==='change'));}
    muted.addEventListener('change',()=>store.update({muted:muted.checked}));quality.addEventListener('change',()=>store.update({quality:quality.value as 'low'|'balanced'|'high'}));
    preview.addEventListener('click',()=>audio.preview());byId('settings-reset').addEventListener('click',()=>store.reset());
    byId('settings-close').addEventListener('click',()=>this.close());this.dialog.addEventListener('cancel',event=>{event.preventDefault();this.close();});
  }
  show(){if(this.dialog.open)return;this.dialog.showModal();(document.getElementById('settings-volume') as HTMLInputElement).focus({preventScroll:true});}
  close(){this.audio.cancelPreview();this.dialog.close();this.openButton.focus({preventScroll:true});}
}
