async function guildRequest(path, body) {
  const options = body === undefined ? {} : {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  };
  const response = await fetch('/api/' + path, options);
  const result = await response.json();
  if (!response.ok) {
    const problem = new Error(result.error || '请求失败');
    problem.status = response.status;
    throw problem;
  }
  return result;
}
