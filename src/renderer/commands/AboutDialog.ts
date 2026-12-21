export function createAboutDialog() {
  const aboutDialog = document.createElement('dialog');
  aboutDialog.className = 'command-bar__parameter-dialog command-bar__about-dialog';
  const aboutTitle = document.createElement('h2');
  aboutTitle.className = 'command-bar__parameter-title';
  aboutTitle.id = 'command-bar-about-title';
  aboutTitle.textContent = 'About Git Pro';
  aboutDialog.setAttribute('aria-labelledby', aboutTitle.id);

  const buildDate = new Date(__BUILD_DATE__);
  const formattedBuildDate =
    Number.isNaN(buildDate.getTime())
      ? __BUILD_DATE__
      : buildDate.toLocaleString();
  const aboutDetails = document.createElement('dl');
  aboutDetails.className = 'command-bar__about-details';
  for (const [label, value] of [
    ['Version', __APP_VERSION__],
    ['Build date', formattedBuildDate],
    ['Build', __BUILD_TARGET__],
  ]) {
    const term = document.createElement('dt');
    term.textContent = label;
    const detail = document.createElement('dd');
    detail.textContent = value;
    aboutDetails.append(term, detail);
  }
  const closeAboutButton = document.createElement('button');
  closeAboutButton.type = 'button';
  closeAboutButton.className = 'command-bar__btn';
  closeAboutButton.textContent = 'Close';
  const aboutActions = document.createElement('div');
  aboutActions.className = 'command-bar__parameter-actions';
  aboutActions.appendChild(closeAboutButton);
  aboutDialog.append(aboutTitle, aboutDetails, aboutActions);

  const onCloseAboutClick = (): void => {
    aboutDialog.close();
  };

  closeAboutButton.addEventListener('click', onCloseAboutClick);

  return {
    element: aboutDialog,
    showAbout(): void {
      if (!aboutDialog.open) {
        aboutDialog.showModal();
        closeAboutButton.focus();
      }
    },
    destroy(): void {
      closeAboutButton.removeEventListener('click', onCloseAboutClick);
      aboutDialog.remove();
    },
  };
}
