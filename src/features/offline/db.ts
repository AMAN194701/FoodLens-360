const database = 'foodlens-offline';
export const draftStore = 'scan-drafts';
export const catalogueStore = 'public-catalogue';
let opening: Promise<IDBDatabase> | undefined;

function open() {
  if (!opening) {
    const request = indexedDB.open(database,2);
    opening = new Promise<IDBDatabase>((resolve,reject)=>{
      request.onupgradeneeded = (event) => {
        if(event.oldVersion<1) request.result.createObjectStore(draftStore,{keyPath:['owner','id']}).createIndex('workspace','owner');
        if(event.oldVersion<2) request.result.createObjectStore(catalogueStore,{keyPath:'key'});
      };
      request.onsuccess = () => {
        const db=request.result;
        db.onversionchange=()=>{db.close();opening=undefined;};
        db.onclose=()=>{opening=undefined;};
        resolve(db);
      };
      request.onerror = () => reject(request.error);
      request.onblocked = () => reject(new Error('Close another FoodLens tab and try again.'));
    }).catch((error:unknown)=>{opening=undefined;throw error;});
  }
  return opening;
}

export async function transaction<T>(mode:IDBTransactionMode,operation:(store:IDBObjectStore, done:(value:T)=>void, fail:(error:unknown)=>void)=>void, storeName=draftStore) {
  const db=await open();
  return new Promise<T>((resolve,reject)=>{
    const tx=db.transaction(storeName,mode);
    let result:T;
    let failure:unknown;
    tx.oncomplete=()=>resolve(result);
    tx.onerror=()=>reject(failure ?? tx.error);
    tx.onabort=()=>reject(failure ?? tx.error);
    const fail=(error:unknown)=>{failure=error;tx.abort();};
    try {operation(tx.objectStore(storeName),(value)=>{result=value;},fail);}
    catch (error) {fail(error);}
  });
}
