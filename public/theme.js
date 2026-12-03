try{var t=localStorage.getItem('tempofx-theme');document.documentElement.dataset.mode=(t==='dark'||t==='light')?t:(matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light')}catch(e){}
