export class UserError extends Error {}
export async function requestJSON<T>(path:string, init:RequestInit, signal:AbortSignal):Promise<T>{
  try {
    const response=await fetch(path,{...init,signal:AbortSignal.any([signal,AbortSignal.timeout(90000)])})
    if(!response.ok) {
      const reason:Record<number,string>={
        401:'Your authorization has expired. Enter a current administrator token.',
        403:'Approval denied. Check your administrator token and permissions.',
        404:'This generation is unavailable. Import the source files again.',
        409:'Approval blocked. Validate the timetable and resolve the remaining violations.',
        422:'Check the worksheet headers and values before trying again.',
        503:path.endsWith('/approve')?'Approval is unavailable. Ask your administrator to check the server configuration.':'Scheduling is unavailable. Try again later.'
      }
      throw new UserError(reason[response.status]??'The scheduling service could not complete this request. Please retry.')
    }
    return await response.json() as T
  } catch(error){
    if(error instanceof UserError)throw error
    throw new UserError('Could not reach the scheduling service. Check your connection and retry. A submitted job may still be running.')
  }
}
