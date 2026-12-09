// What the Scope saves goes to a download: a CSV or a PNG, named for the scope.

export const download = (name: string, href: string) => {
  const a = document.createElement("a");
  a.href = href;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
};
