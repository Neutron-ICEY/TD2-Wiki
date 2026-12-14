import {mount} from './reader.js';

const controller = new AbortController();
const request = async path => {
  const res=await fetch(path,{signal:controller.signal});
  if(!res.ok)throw Error(res.status);
  return res.json();
};
const root = document.querySelector('.td2-atlas[data-atlas]');
mount(root, controller.signal, request, path => path).catch(() => controller.abort());
